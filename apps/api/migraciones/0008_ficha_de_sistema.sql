ALTER TABLE "cotizaciones" ADD COLUMN "enviada" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "cubos" ADD COLUMN "tarde" boolean;--> statement-breakpoint
ALTER TABLE "equipos" ADD COLUMN "instalado_por" text;--> statement-breakpoint
ALTER TABLE "equipos" ADD COLUMN "reemplaza_a" uuid;--> statement-breakpoint
ALTER TABLE "sistemas" ADD COLUMN "circuito" jsonb;--> statement-breakpoint
ALTER TABLE "visitas" ADD COLUMN "empezada" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "visitas" ADD COLUMN "enviada" timestamp with time zone;