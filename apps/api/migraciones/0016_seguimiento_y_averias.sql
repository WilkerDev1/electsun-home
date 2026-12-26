CREATE TABLE "averias" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"sistema_id" uuid NOT NULL,
	"motivo" text NOT NULL,
	"desde" timestamp with time zone NOT NULL,
	"hasta" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "cotizaciones" ADD COLUMN "seguida" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "cotizaciones" ADD COLUMN "entregada" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "averias" ADD CONSTRAINT "averias_sistema_id_sistemas_id_fk" FOREIGN KEY ("sistema_id") REFERENCES "public"."sistemas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "averias_sistema_id_hasta_index" ON "averias" USING btree ("sistema_id","hasta");--> statement-breakpoint
-- Hasta aquí «vista» quería decir que le había llegado, y las enviadas antes de anotarlo llevaban la hora del envío sin que constara nada.
UPDATE "cotizaciones" SET "entregada" = CASE WHEN "vista" <> "enviada" THEN "vista" END, "vista" = NULL WHERE "vista" IS NOT NULL;--> statement-breakpoint
UPDATE "cotizaciones" SET "seguida" = true WHERE "id" IN (SELECT "de" FROM "registro" WHERE "que" = 'enviada');--> statement-breakpoint
UPDATE "registro" SET "antes" = "antes" - 'vista' WHERE "que" = 'enviada' AND "antes" IS NOT NULL;
