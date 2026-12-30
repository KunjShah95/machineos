import { factoryRows } from "./i18n-factory.ts";
import { floorRows } from "./i18n-floor.ts";
import { templateRows } from "./i18n-templates.ts";
import { rows as general } from "./i18n-text.ts";

/** Every translation. Large, so i18n.ts fetches it only for people who read Hindi or Gujarati. */
export const rows = [...general, ...templateRows, ...factoryRows, ...floorRows];
export const books = { hi: new Map(rows.map((r) => [r[0], r[1]])), gu: new Map(rows.map((r) => [r[0], r[2]])) };
