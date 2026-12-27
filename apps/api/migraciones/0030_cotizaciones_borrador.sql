ALTER TABLE "cotizaciones" ADD COLUMN "nota" text;--> statement-breakpoint
ALTER TABLE "cotizaciones" ADD COLUMN "anotada" jsonb;--> statement-breakpoint
ALTER TABLE "cotizaciones" ADD COLUMN "reintento" uuid;--> statement-breakpoint
CREATE UNIQUE INDEX "cotizaciones_reintento_index" ON "cotizaciones" USING btree ("reintento");