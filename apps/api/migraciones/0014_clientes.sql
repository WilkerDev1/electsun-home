CREATE TABLE "contactos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"cliente_id" uuid NOT NULL,
	"nombre" text NOT NULL,
	"que" text,
	"telefono" text,
	"correo" text,
	"sistema_id" uuid,
	"orden" integer NOT NULL
);
--> statement-breakpoint
ALTER TABLE "cotizaciones" ALTER COLUMN "sistema_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "clientes" ADD COLUMN "contacto" text;--> statement-breakpoint
ALTER TABLE "clientes" ADD COLUMN "contacto_que" text;--> statement-breakpoint
ALTER TABLE "clientes" ADD COLUMN "desde" date;--> statement-breakpoint
ALTER TABLE "cotizaciones" ADD COLUMN "cliente_id" uuid;--> statement-breakpoint
ALTER TABLE "usuarios" ADD COLUMN "ultima_entrada" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "contactos" ADD CONSTRAINT "contactos_cliente_id_clientes_id_fk" FOREIGN KEY ("cliente_id") REFERENCES "public"."clientes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contactos" ADD CONSTRAINT "contactos_sistema_id_sistemas_id_fk" FOREIGN KEY ("sistema_id") REFERENCES "public"."sistemas"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "contactos_cliente_id_index" ON "contactos" USING btree ("cliente_id");--> statement-breakpoint
ALTER TABLE "cotizaciones" ADD CONSTRAINT "cotizaciones_cliente_id_clientes_id_fk" FOREIGN KEY ("cliente_id") REFERENCES "public"."clientes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "cotizaciones_cliente_id_index" ON "cotizaciones" USING btree ("cliente_id");--> statement-breakpoint
ALTER TABLE "cotizaciones" ADD CONSTRAINT "cotizaciones_de_quien" CHECK (("cotizaciones"."sistema_id" is null) <> ("cotizaciones"."cliente_id" is null));