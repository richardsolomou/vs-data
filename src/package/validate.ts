// vs-data/validate: the schema validators, for Node. They compile schemas with Ajv, which a page under a CSP without
// 'unsafe-eval' cannot run, so the pure subpaths never import them.
export { validateRelease, type ReleaseValidation } from "../catalogue-identity/identity.ts";
export { validateDefinitions, type DefinitionsValidation } from "../roster-definitions/definitions.ts";
export { validateSnapshot, validateHistory, type SnapshotValidation, type HistoryValidation } from "../points/validate.ts";
export { validatePack, type PackValidation } from "../mission-packs/validate.ts";
export { verify as verifyTerrain, verifyDataset as verifyTerrainDataset, type Verification as TerrainVerification } from "../terrain/verify.ts";
export { validate as validateRuleRecord, type Validation as RuleRecordValidation } from "../validate.ts";
export { verifyRelease } from "../releases/release.ts";
export { verifyCatalogueRelease, readCatalogueRelease } from "../catalogue-releases/catalogue.ts";
