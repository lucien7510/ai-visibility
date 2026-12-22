import type { Brand, CompetitorSeed, ContactItem, DB, Product, QuestionSeed, SpecRow } from "./types";
import { LEGACY_QUESTION_META, fallbackTopic } from "./questions";
import { catalogEngines } from "./platforms";

/**
 * 空白模板：所有品牌资料、产品、问题、竞品均留空，由使用者自行录入。
 * 本文件不内置任何真实企业、产品或联系方式信息。
 */
const brand: Brand = {
  logo: "",
  assets: [],
  name: "",
  shortName: "",
  enName: "",
  aliases: [],
  site: "",
  industry: "",
  region: "",
  founded: "",
  intro: "",
  description: "",
  creditCode: "",
  legalRep: "",
  regCapital: "",
  companyType: "",
  regAddress: "",
  mailAddress: "",
  postalCode: "",
  bizScope: "",
  employees: "",
  stockCode: "",
  customers: [],
  patents: [],
  honors: [],
  social: [],
  keywords: [],
};

const contacts: ContactItem[] = [];

/** 产品参数模板：按产品 id 索引，由使用者在品牌知识库中录入 */
export const specsByProduct: Record<string, SpecRow[]> = {};

const products: Product[] = [];

const competitors: CompetitorSeed[] = [];

type Row = [string, QuestionSeed["type"], string, string | null, QuestionSeed["expect"]?];

const rows: Row[] = [];

const questions: QuestionSeed[] = rows.map(([id, type, text, productId, expect]) => {
  const meta = LEGACY_QUESTION_META[id];
  return {
    id,
    type,
    text,
    productId,
    weight: type === "product" ? 1.2 : type === "brand" ? 1 : 1.1,
    enabled: true,
    expect,
    topicType: meta?.topicType ?? fallbackTopic(type),
    audience: meta?.audience ?? "",
  };
});

export function emptyDb(): DB {
  return {
    version: 17,
    brand: {
      ...brand,
      aliases: [...brand.aliases],
      customers: [],
      patents: [],
      honors: [],
      social: [...(brand.social ?? [])],
      keywords: [...(brand.keywords ?? [])],
    },
    contacts: contacts.map((c) => ({ ...c })),
    products: products.map((p) => ({
      ...p,
      specs: p.specs.map((s) => ({ ...s })),
      highlights: [...p.highlights],
      images: [],
      brochures: [],
    })),
    competitors,
    competitorCandidates: [],
    dismissedCompetitors: [],
    sources: [],
    questions,
    engines: catalogEngines(),
    runs: [],
    answers: [],
    settings: { concurrency: 4, temperature: 0, samples: 1, priceIn: 0.8, priceOut: 2, arkApiKey: undefined, arkBaseUrl: undefined, questionEditLocked: false, platformKeys: {} },
  };
}
