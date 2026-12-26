CREATE TABLE "cambios_instalacion" (
	"id" uuid PRIMARY KEY NOT NULL,
	"sistema_id" uuid NOT NULL,
	"cambio" jsonb NOT NULL,
	"cuando" timestamp with time zone NOT NULL,
	"recibido" timestamp with time zone NOT NULL,
	"usuario_id" uuid,
	"quien" text NOT NULL,
	"aplicado" boolean,
	"espera" text
);
--> statement-breakpoint
CREATE TABLE "dibujos" (
	"sistema_id" uuid NOT NULL,
	"usuario_id" uuid,
	"forma" text NOT NULL,
	"sitios" jsonb,
	"cuando" timestamp with time zone NOT NULL,
	CONSTRAINT "dibujos_uno" UNIQUE NULLS NOT DISTINCT("sistema_id","usuario_id","forma")
);
--> statement-breakpoint
CREATE TABLE "lecturas_medidor" (
	"id" uuid PRIMARY KEY NOT NULL,
	"sistema_id" uuid NOT NULL,
	"ts" timestamp with time zone NOT NULL,
	"kwh" double precision NOT NULL,
	"entregado" double precision,
	"en_lugar_de" uuid,
	"recibido" timestamp with time zone NOT NULL,
	"usuario_id" uuid,
	"quien" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "fotos" ALTER COLUMN "visita_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "fotos" ADD COLUMN "sistema_id" uuid;--> statement-breakpoint
ALTER TABLE "fotos" ADD COLUMN "pieza" text;--> statement-breakpoint
ALTER TABLE "fotos" ADD COLUMN "que" text;--> statement-breakpoint
ALTER TABLE "fotos" ADD COLUMN "lectura_id" uuid;--> statement-breakpoint
ALTER TABLE "fotos" ADD COLUMN "quien" text;--> statement-breakpoint
ALTER TABLE "sistemas" ADD COLUMN "red_puesta" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "sistemas" ADD COLUMN "creado_por" uuid;--> statement-breakpoint
ALTER TABLE "visitas" ADD COLUMN "sin_resolver" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "cambios_instalacion" ADD CONSTRAINT "cambios_instalacion_sistema_id_sistemas_id_fk" FOREIGN KEY ("sistema_id") REFERENCES "public"."sistemas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cambios_instalacion" ADD CONSTRAINT "cambios_instalacion_usuario_id_usuarios_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dibujos" ADD CONSTRAINT "dibujos_sistema_id_sistemas_id_fk" FOREIGN KEY ("sistema_id") REFERENCES "public"."sistemas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dibujos" ADD CONSTRAINT "dibujos_usuario_id_usuarios_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lecturas_medidor" ADD CONSTRAINT "lecturas_medidor_sistema_id_sistemas_id_fk" FOREIGN KEY ("sistema_id") REFERENCES "public"."sistemas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lecturas_medidor" ADD CONSTRAINT "lecturas_medidor_usuario_id_usuarios_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "cambios_instalacion_sistema_id_cuando_index" ON "cambios_instalacion" USING btree ("sistema_id","cuando");--> statement-breakpoint
CREATE INDEX "lecturas_medidor_sistema_id_ts_index" ON "lecturas_medidor" USING btree ("sistema_id","ts");--> statement-breakpoint
ALTER TABLE "fotos" ADD CONSTRAINT "fotos_sistema_id_sistemas_id_fk" FOREIGN KEY ("sistema_id") REFERENCES "public"."sistemas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sistemas" ADD CONSTRAINT "sistemas_creado_por_usuarios_id_fk" FOREIGN KEY ("creado_por") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "fotos_sistema_id_index" ON "fotos" USING btree ("sistema_id");--> statement-breakpoint
CREATE UNIQUE INDEX "fotos_pieza_reintento" ON "fotos" USING btree ("sistema_id","cliente_id");--> statement-breakpoint
ALTER TABLE "fotos" ADD CONSTRAINT "fotos_de_quien" CHECK (("fotos"."visita_id" is null) <> ("fotos"."sistema_id" is null));--> statement-breakpoint
ALTER TABLE "fotos" ADD CONSTRAINT "fotos_de_pieza" CHECK (("fotos"."sistema_id" is null) = ("fotos"."pieza" is null));