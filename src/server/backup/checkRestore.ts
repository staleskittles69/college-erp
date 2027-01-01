import type { Db } from "mongodb";

// Compares a restored database with the original. Only reads, from both.

export interface RestoreReport {
  /** Must be fixed before the restored copy is used. */
  problems: string[];
  /** Expected after restoring an older backup, but someone should look at them. */
  differences: string[];
  collectionsChecked: number;
}

const SERIES = [
  { id: "invoice", prefix: "INV", field: "number" },
  { id: "receipt", prefix: "RCP", field: "entries.number" },
  { id: "refund", prefix: "RFD", field: "entries.number" },
] as const;

async function collectionNames(db: Db): Promise<string[]> {
  const found = await db.listCollections({ type: "collection" }, { nameOnly: true }).toArray();
  return found.map((collection) => collection.name).filter((name) => !name.startsWith("system.")).sort();
}

interface IndexInfo {
  label: string;
  expires: boolean;
}

/** Each index described by what it does, since the name alone doesn't show that "unique" was lost. */
async function indexesOf(db: Db, name: string): Promise<IndexInfo[]> {
  const indexes = await db.collection(name).listIndexes().toArray();
  return indexes.map((index) => {
    const rules = [
      index.unique && "unique",
      index.sparse && "sparse",
      index.expireAfterSeconds !== undefined && `expires after ${index.expireAfterSeconds}s`,
      index.partialFilterExpression && `only where ${JSON.stringify(index.partialFilterExpression)}`,
    ].filter(Boolean);
    return {
      label: `${JSON.stringify(index.key)}${rules.length ? ` (${rules.join(", ")})` : ""}`,
      expires: index.expireAfterSeconds !== undefined,
    };
  });
}

/** The highest number given out in a series, read from the invoices themselves. */
async function highestUsed(db: Db, { prefix, field }: (typeof SERIES)[number]): Promise<number> {
  const [highest] = await db
    .collection("studentinvoices")
    .aggregate<{ value: number }>([
      ...(field === "number" ? [] : [{ $unwind: "$entries" }]),
      { $match: { [field]: { $regex: `^${prefix}-[0-9]+$` } } },
      { $group: { _id: null, value: { $max: { $toDouble: { $arrayElemAt: [{ $split: [`$${field}`, "-"] }, 1] } } } } },
    ])
    .toArray();
  return highest?.value ?? 0;
}

async function counterValue(db: Db, id: string): Promise<number> {
  const counter = await db.collection<{ _id: string; value: number }>("financecounters").findOne({ _id: id });
  return counter?.value ?? 0;
}

export async function checkRestore(original: Db, restored: Db): Promise<RestoreReport> {
  const problems: string[] = [];
  const differences: string[] = [];
  const [names, restoredNames] = await Promise.all([collectionNames(original), collectionNames(restored)]);
  if (names.length === 0) problems.push("The original database is empty. Check its address.");

  for (const name of names) {
    if (!restoredNames.includes(name)) {
      const count = await original.collection(name).countDocuments();
      if (count > 0) problems.push(`${name}: missing from the restored copy (the original has ${count} records)`);
      else differences.push(`${name}: missing from the restored copy, but it's empty in the original`);
      continue;
    }
    const [indexes, restoredIndexes, count, restoredCount] = await Promise.all([
      indexesOf(original, name),
      indexesOf(restored, name),
      original.collection(name).countDocuments(),
      restored.collection(name).countDocuments(),
    ]);
    const present = new Set(restoredIndexes.map((index) => index.label));
    for (const index of indexes) {
      if (!present.has(index.label)) problems.push(`${name}: index ${index.label} is missing`);
    }
    // Sessions, login counters and the like delete themselves, so their counts never match.
    if (indexes.some((index) => index.expires)) continue;
    if (count > 0 && restoredCount === 0) problems.push(`${name}: empty in the restored copy (the original has ${count} records)`);
    else if (count !== restoredCount) differences.push(`${name}: ${count} records in the original, ${restoredCount} in the restored copy`);
  }
  for (const name of restoredNames) {
    if (!names.includes(name)) differences.push(`${name}: only in the restored copy`);
  }

  // An older backup has older counters. Receipts printed since then would have their numbers given
  // out a second time, so the restored counters must be past everything the original ever used.
  for (const series of SERIES) {
    const [counter, ...used] = await Promise.all([
      counterValue(restored, series.id),
      counterValue(original, series.id),
      highestUsed(original, series),
      highestUsed(restored, series),
    ]);
    const needed = Math.max(...used);
    if (counter < needed) {
      problems.push(`financecounters: "${series.id}" is at ${counter} but must be at least ${needed}, or numbers will be used twice`);
    }
  }

  return { problems, differences, collectionsChecked: names.length };
}
