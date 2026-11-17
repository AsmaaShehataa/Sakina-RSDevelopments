import "dotenv/config";
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL || "postgres://localhost:5432/sakinah_build_test";
process.env.STORAGE_DIR = process.env.TEST_STORAGE_DIR || "./.test-storage";
(process.env as any).NODE_ENV = "test";
