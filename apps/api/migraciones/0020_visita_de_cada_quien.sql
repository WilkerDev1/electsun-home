ALTER TABLE "fotos" ADD COLUMN "recibida" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "hechos_visita" ADD COLUMN "dijo" text DEFAULT 'tecnico' NOT NULL;--> statement-breakpoint
ALTER TABLE "visitas" ADD COLUMN "respondidas" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "visitas" ADD COLUMN "terminada" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "visitas" ADD COLUMN "llego" jsonb;--> statement-breakpoint
ALTER TABLE "visitas" ADD COLUMN "aparte_de" uuid;--> statement-breakpoint
CREATE UNIQUE INDEX "visitas_aparte" ON "visitas" USING btree ("aparte_de","tecnico_id");--> statement-breakpoint
-- Lo que el servidor supuso al enviar un informe: lleva la hora exacta del envío y ninguna nota.
UPDATE "hechos_visita" h SET "dijo" = 'nadie' FROM "visitas" v WHERE v."id" = h."visita_id" AND h."que" = 'termine' AND h."nota" IS NULL AND h."cuando" = v."enviada";
