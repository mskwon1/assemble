CREATE TABLE "runtime_schema_version" (
	"id" integer PRIMARY KEY NOT NULL,
	"applied_at" timestamp with time zone DEFAULT now() NOT NULL
);
