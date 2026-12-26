ALTER TABLE "alertas" ADD COLUMN "asunto" text DEFAULT 'aviso_equipo' NOT NULL;--> statement-breakpoint
ALTER TABLE "alertas" ADD COLUMN "fuentes" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "cubos" ADD COLUMN "origen" text DEFAULT 'emulado' NOT NULL;--> statement-breakpoint
ALTER TABLE "cubos" ADD COLUMN "tension" double precision;--> statement-breakpoint
ALTER TABLE "cubos" ADD COLUMN "generador" double precision;--> statement-breakpoint
ALTER TABLE "diarios" ADD COLUMN "origen" text DEFAULT 'emulado' NOT NULL;--> statement-breakpoint
ALTER TABLE "equipos" ADD COLUMN "retirado" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "fotos" ADD COLUMN "cliente_id" uuid;--> statement-breakpoint
ALTER TABLE "hallazgos" ADD COLUMN "cliente_id" uuid;--> statement-breakpoint
ALTER TABLE "sistemas" ADD COLUMN "direccion" text;--> statement-breakpoint
ALTER TABLE "sistemas" ADD COLUMN "averia" jsonb;--> statement-breakpoint
ALTER TABLE "visitas" ADD COLUMN "cambios" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
CREATE INDEX "asignaciones_tecnico_id_index" ON "asignaciones" USING btree ("tecnico_id");--> statement-breakpoint
CREATE INDEX "cotizaciones_sistema_id_index" ON "cotizaciones" USING btree ("sistema_id");--> statement-breakpoint
CREATE INDEX "equipos_sistema_id_index" ON "equipos" USING btree ("sistema_id");--> statement-breakpoint
CREATE INDEX "escaneos_sistema_id_index" ON "escaneos" USING btree ("sistema_id");--> statement-breakpoint
CREATE INDEX "facturas_sistema_id_index" ON "facturas" USING btree ("sistema_id");--> statement-breakpoint
CREATE INDEX "fotos_visita_id_index" ON "fotos" USING btree ("visita_id");--> statement-breakpoint
CREATE UNIQUE INDEX "fotos_reintento" ON "fotos" USING btree ("visita_id","cliente_id");--> statement-breakpoint
CREATE INDEX "hallazgos_visita_id_index" ON "hallazgos" USING btree ("visita_id");--> statement-breakpoint
CREATE UNIQUE INDEX "hallazgos_reintento" ON "hallazgos" USING btree ("visita_id","cliente_id");--> statement-breakpoint
CREATE INDEX "sistemas_cliente_id_index" ON "sistemas" USING btree ("cliente_id");--> statement-breakpoint
CREATE INDEX "solicitudes_sistema_id_index" ON "solicitudes" USING btree ("sistema_id");--> statement-breakpoint
CREATE INDEX "strings_sistema_id_index" ON "strings" USING btree ("sistema_id");--> statement-breakpoint
CREATE INDEX "visitas_tecnico_id_index" ON "visitas" USING btree ("tecnico_id");