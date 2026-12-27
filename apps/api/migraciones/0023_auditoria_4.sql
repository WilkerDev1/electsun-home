ALTER TABLE "cambios_instalacion" ADD COLUMN "quitado" jsonb;--> statement-breakpoint
ALTER TABLE "diarios" ADD COLUMN "generador" double precision;--> statement-breakpoint
ALTER TABLE "diarios" ADD COLUMN "origen_generador" double precision;--> statement-breakpoint
ALTER TABLE "diarios" ADD COLUMN "regla" integer;--> statement-breakpoint
ALTER TABLE "visitas" ADD COLUMN "dejaron" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
UPDATE "visitas" SET "dejaron" = (SELECT jsonb_object_agg(t, to_char(coalesce("enviada", "cerrada", "cancelada", now()) AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')) FROM jsonb_array_elements_text("tuvieron") AS t) WHERE jsonb_array_length("tuvieron") > 0;--> statement-breakpoint
UPDATE "diarios" SET "origen_solar" = greatest(coalesce("pv", 0), 0) WHERE "origen_solar" > greatest(coalesce("pv", 0), 0);
