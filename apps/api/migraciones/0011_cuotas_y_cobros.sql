ALTER TABLE "cotizaciones" ADD COLUMN "duracion_min" integer;--> statement-breakpoint
ALTER TABLE "diarios" ADD COLUMN "carga_calculada" boolean;--> statement-breakpoint
ALTER TABLE "facturas" ADD COLUMN "concepto" text;--> statement-breakpoint
ALTER TABLE "facturas" ADD COLUMN "periodo_desde" date;--> statement-breakpoint
ALTER TABLE "facturas" ADD COLUMN "periodo_hasta" date;--> statement-breakpoint
ALTER TABLE "facturas" ADD COLUMN "comprobante" text;--> statement-breakpoint
ALTER TABLE "facturas" ADD COLUMN "anulada" jsonb;--> statement-breakpoint
ALTER TABLE "solicitudes" ADD COLUMN "cerrada" jsonb;--> statement-breakpoint
CREATE UNIQUE INDEX "facturas_sistema_id_periodo_desde_index" ON "facturas" USING btree ("sistema_id","periodo_desde");--> statement-breakpoint
UPDATE "facturas" f SET "concepto" = c."motivo" FROM "cotizaciones" c WHERE f."cotizacion_id" = c."id" AND f."concepto" IS NULL;
