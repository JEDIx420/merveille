/**
 * Coalesce this one Inbox read's independent SELECTs into real D1 batches.
 * D1 counts each batch as one read subrequest. No cache survives the request,
 * and writes cannot pass through this adapter.
 */
export function notificationReadBatch(db: D1Database): D1Database {
  type ReadResult = D1Result<Record<string, unknown>>;
  type Entry = {
    statement: D1PreparedStatement;
    resolve: (value: ReadResult) => void;
    reject: (reason: unknown) => void;
  };
  const reads = new Map<string, Promise<ReadResult>>();
  let pending: Entry[] = [];
  let scheduled = false;
  function read(statement: D1PreparedStatement, key: string) {
    const cached = reads.get(key);
    if (cached) return cached;
    const promise = new Promise<ReadResult>((resolve, reject) => {
      pending.push({ statement, resolve, reject });
      if (!scheduled) {
        scheduled = true;
        queueMicrotask(async () => {
          const entries = pending;
          pending = [];
          scheduled = false;
          try {
            const results = await db.batch<Record<string, unknown>>(entries.map((entry) => entry.statement));
            entries.forEach((entry, index) => {
              if (!results[index]?.success) entry.reject(new Error("Inbox details could not be loaded."));
              else entry.resolve(results[index]);
            });
          } catch (error) {
            entries.forEach((entry) => entry.reject(error));
          }
        });
      }
    });
    reads.set(key, promise);
    return promise;
  }
  function statement(sql: string, prepared: D1PreparedStatement, values: unknown[] = []): D1PreparedStatement {
    return new Proxy(prepared, {
      get(target, property) {
        if (property === "bind") return (...args: unknown[]) => statement(sql, target.bind(...args), args);
        if (property === "all") return () => read(target, JSON.stringify([sql, values]));
        if (property === "first") return async (column?: string) => {
          const result = await read(target, JSON.stringify([sql, values]));
          const row = result.results[0] || null;
          return column && row ? row[column] : row;
        };
        if (property === "run" || property === "raw") return () => { throw new Error("Inbox hydration supports SELECT reads only."); };
        const value = Reflect.get(target, property);
        return typeof value === "function" ? value.bind(target) : value;
      },
    });
  }
  return new Proxy(db, {
    get(target, property) {
      if (property === "prepare") return (sql: string) => {
        if (!/^\s*SELECT\b/i.test(sql)) throw new Error("Inbox hydration supports SELECT reads only.");
        return statement(sql, target.prepare(sql));
      };
      if (property === "batch" || property === "exec") return () => { throw new Error("Inbox hydration supports SELECT reads only."); };
      const value = Reflect.get(target, property);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
}
