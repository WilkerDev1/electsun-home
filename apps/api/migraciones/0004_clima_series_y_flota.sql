CREATE TABLE "clima_horas" (
	"zona" text NOT NULL,
	"ts" timestamp with time zone NOT NULL,
	"horas" integer NOT NULL,
	"datos" jsonb NOT NULL,
	CONSTRAINT "clima_horas_zona_ts_pk" PRIMARY KEY("zona","ts")
);
--> statement-breakpoint
CREATE TABLE "clima_zonas" (
	"zona" text PRIMARY KEY NOT NULL,
	"expira" timestamp with time zone,
	"modificado" text,
	"obtenido" timestamp with time zone,
	"intento" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "pronosticos" (
	"sistema_id" uuid NOT NULL,
	"dia" date NOT NULL,
	"kwh" double precision NOT NULL,
	"creado" timestamp with time zone NOT NULL,
	CONSTRAINT "pronosticos_sistema_id_dia_pk" PRIMARY KEY("sistema_id","dia")
);
--> statement-breakpoint
CREATE TABLE "relevos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"sistema_id" uuid NOT NULL,
	"ts" timestamp with time zone NOT NULL,
	"antes" jsonb NOT NULL,
	"despues" jsonb NOT NULL
);
--> statement-breakpoint
ALTER TABLE "alertas" ADD COLUMN "episodios" jsonb;--> statement-breakpoint
ALTER TABLE "cubos" ADD COLUMN "medidas" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "diarios" ADD COLUMN "medidas" jsonb;--> statement-breakpoint
ALTER TABLE "sistemas" ADD COLUMN "provincia" text;--> statement-breakpoint
ALTER TABLE "sistemas" ADD COLUMN "costo_instalacion" double precision;--> statement-breakpoint
ALTER TABLE "sistemas" ADD COLUMN "inversor_visto" jsonb;--> statement-breakpoint
ALTER TABLE "pronosticos" ADD CONSTRAINT "pronosticos_sistema_id_sistemas_id_fk" FOREIGN KEY ("sistema_id") REFERENCES "public"."sistemas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "relevos" ADD CONSTRAINT "relevos_sistema_id_sistemas_id_fk" FOREIGN KEY ("sistema_id") REFERENCES "public"."sistemas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "relevos_sistema_id_ts_index" ON "relevos" USING btree ("sistema_id","ts");