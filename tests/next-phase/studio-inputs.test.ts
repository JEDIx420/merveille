import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";
import ts from "typescript";

it("uses Studio pickers throughout the workspace, including specialist forms", () => {
  const violations: string[] = [];
  const names = readdirSync("src", { recursive: true, encoding: "utf8" });
  for (const name of names.filter((name) => name.endsWith(".tsx"))) {
    const file = ts.createSourceFile(
      name,
      readFileSync(join("src", name), "utf8"),
      ts.ScriptTarget.Latest,
    );
    function inspect(node: ts.Node) {
      if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
        const tag = node.tagName.getText(file);
        if (
          tag === "select" ||
          tag === "datalist" ||
          (tag === "input" &&
            node.attributes.properties.some(
              (prop) =>
                ts.isJsxAttribute(prop) &&
                (prop.name.getText(file) === "list" ||
                  (prop.name.getText(file) === "type" &&
                    /["'](date|time|datetime-local|month|week|color)["']/.test(
                      prop.initializer?.getText(file) ?? "",
                    ))),
            ))
        ) {
          violations.push(
            name +
              " line " +
              (file.getLineAndCharacterOfPosition(node.getStart(file)).line +
                1),
          );
        }
      }
      ts.forEachChild(node, inspect);
    }
    inspect(file);
  }
  expect(violations).toEqual([]);
});
