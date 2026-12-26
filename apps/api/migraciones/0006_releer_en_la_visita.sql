ALTER TABLE "visitas" ADD COLUMN "lecturas_anteriores" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "visitas" ADD COLUMN "del_inversor" jsonb;