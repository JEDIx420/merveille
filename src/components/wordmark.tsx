import React from "react";
import { BRAND_CONFIG } from "@/shared/config";
import styles from "./wordmark.module.css";

export function Wordmark() {
  const name = BRAND_CONFIG.companyName;
  const dot = name.lastIndexOf(".");
  return (
    <strong className={styles.name}>
      {dot < 1 ? name : <>{name.slice(0, dot)}<span>{name.slice(dot)}</span></>}
    </strong>
  );
}
