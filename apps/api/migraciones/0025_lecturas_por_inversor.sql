CREATE TABLE "crudo_inversor" (
	"sistema_id" uuid NOT NULL,
	"puesto" uuid NOT NULL,
	"ts" timestamp with time zone NOT NULL,
	"origen" text NOT NULL,
	"valores" jsonb NOT NULL,
	"fallidas" jsonb NOT NULL,
	CONSTRAINT "crudo_inversor_sistema_id_puesto_ts_pk" PRIMARY KEY("sistema_id","puesto","ts")
);
--> statement-breakpoint
CREATE TABLE "cubos_inversor" (
	"sistema_id" uuid NOT NULL,
	"puesto" uuid NOT NULL,
	"ts" timestamp with time zone NOT NULL,
	"origen" text NOT NULL,
	"tension" double precision,
	"generador" double precision,
	"pv" double precision,
	"pv_de" text DEFAULT 'declarado' NOT NULL,
	"carga" double precision,
	"red" double precision,
	"bateria" double precision,
	"soc" double precision,
	"contadores" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"medidas" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"tarde" boolean,
	CONSTRAINT "cubos_inversor_sistema_id_puesto_ts_pk" PRIMARY KEY("sistema_id","puesto","ts")
);
--> statement-breakpoint
CREATE TABLE "diarios_inversor" (
	"sistema_id" uuid NOT NULL,
	"puesto" uuid NOT NULL,
	"dia" date NOT NULL,
	"pv" double precision,
	"importada" double precision,
	"exportada" double precision,
	"carga_bateria" double precision,
	"descarga_bateria" double precision,
	"generador" double precision,
	"entero" boolean NOT NULL,
	"pv_estimado" boolean DEFAULT false NOT NULL,
	"cobertura" double precision NOT NULL,
	"origen" text NOT NULL,
	"medidas" jsonb,
	CONSTRAINT "diarios_inversor_sistema_id_puesto_dia_pk" PRIMARY KEY("sistema_id","puesto","dia")
);
--> statement-breakpoint
CREATE TABLE "ultimos_inversor" (
	"sistema_id" uuid NOT NULL,
	"puesto" uuid NOT NULL,
	"ts" timestamp with time zone NOT NULL,
	"origen" text NOT NULL,
	"ritmo" integer NOT NULL,
	"fallidas" jsonb NOT NULL,
	"valores" jsonb NOT NULL,
	CONSTRAINT "ultimos_inversor_sistema_id_puesto_pk" PRIMARY KEY("sistema_id","puesto")
);
--> statement-breakpoint
DROP INDEX "links_sistema_id_index";--> statement-breakpoint
ALTER TABLE "cubos" ADD COLUMN "van" jsonb;--> statement-breakpoint
ALTER TABLE "cubos" ADD COLUMN "pv_estimado" boolean;--> statement-breakpoint
ALTER TABLE "diarios" ADD COLUMN "van" jsonb;--> statement-breakpoint
ALTER TABLE "diarios" ADD COLUMN "pv_estimado" boolean;--> statement-breakpoint
ALTER TABLE "link_inversores" ADD COLUMN "visto" jsonb;--> statement-breakpoint
ALTER TABLE "relevos" ADD COLUMN "puesto" uuid;--> statement-breakpoint
ALTER TABLE "sistemas" ADD COLUMN "varios_desde" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "sistemas" ADD COLUMN "historia_de" uuid;--> statement-breakpoint
ALTER TABLE "ultimos" ADD COLUMN "planta" jsonb;--> statement-breakpoint
ALTER TABLE "crudo_inversor" ADD CONSTRAINT "crudo_inversor_sistema_id_sistemas_id_fk" FOREIGN KEY ("sistema_id") REFERENCES "public"."sistemas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cubos_inversor" ADD CONSTRAINT "cubos_inversor_sistema_id_sistemas_id_fk" FOREIGN KEY ("sistema_id") REFERENCES "public"."sistemas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "diarios_inversor" ADD CONSTRAINT "diarios_inversor_sistema_id_sistemas_id_fk" FOREIGN KEY ("sistema_id") REFERENCES "public"."sistemas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ultimos_inversor" ADD CONSTRAINT "ultimos_inversor_sistema_id_sistemas_id_fk" FOREIGN KEY ("sistema_id") REFERENCES "public"."sistemas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "links_sistema_id_index" ON "links" USING btree ("sistema_id");