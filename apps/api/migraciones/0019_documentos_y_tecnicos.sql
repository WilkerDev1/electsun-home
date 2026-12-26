CREATE TABLE "documentos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"sistema_id" uuid NOT NULL,
	"nombre" text NOT NULL,
	"tipo" text NOT NULL,
	"ve" text NOT NULL,
	"formato" text NOT NULL,
	"bytes" integer NOT NULL,
	"sha256" text NOT NULL,
	"archivo" text NOT NULL,
	"subido" timestamp with time zone NOT NULL,
	"subido_por" uuid,
	"cliente_id" uuid
);
--> statement-breakpoint
ALTER TABLE "usuarios" ADD COLUMN "telefono" text;--> statement-breakpoint
ALTER TABLE "usuarios" ADD COLUMN "provincias" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "documentos" ADD CONSTRAINT "documentos_sistema_id_sistemas_id_fk" FOREIGN KEY ("sistema_id") REFERENCES "public"."sistemas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "documentos" ADD CONSTRAINT "documentos_subido_por_usuarios_id_fk" FOREIGN KEY ("subido_por") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "documentos_sistema_id_index" ON "documentos" USING btree ("sistema_id");--> statement-breakpoint
CREATE UNIQUE INDEX "documentos_reintento" ON "documentos" USING btree ("sistema_id","cliente_id");