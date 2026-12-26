ALTER TABLE "ausencias" ADD COLUMN "nota" text;--> statement-breakpoint
ALTER TABLE "hallazgos" ADD COLUMN "queda" text;--> statement-breakpoint
ALTER TABLE "sistemas" ADD COLUMN "reserva_pct" double precision;--> statement-breakpoint
ALTER TABLE "visitas" ADD COLUMN "soltada" jsonb;--> statement-breakpoint
ALTER TABLE "visitas" ADD COLUMN "quitados" jsonb DEFAULT '[]'::jsonb NOT NULL;