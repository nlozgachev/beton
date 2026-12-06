import { writeAuditReport } from "@beton/verify";

const file = writeAuditReport();
console.log(`contrast audit written to ${file}`);
