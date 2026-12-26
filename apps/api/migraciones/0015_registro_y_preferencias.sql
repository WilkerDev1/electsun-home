CREATE TABLE "preferencias" (
	"usuario_id" uuid NOT NULL,
	"clave" text NOT NULL,
	"valor" jsonb NOT NULL,
	"puesta" timestamp with time zone NOT NULL,
	CONSTRAINT "preferencias_usuario_id_clave_pk" PRIMARY KEY("usuario_id","clave")
);
--> statement-breakpoint
CREATE TABLE "registro" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "registro_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"que" text NOT NULL,
	"de" uuid NOT NULL,
	"cuando" timestamp with time zone NOT NULL,
	"quien" text NOT NULL,
	"antes" jsonb
);
--> statement-breakpoint
ALTER TABLE "cotizaciones" ADD COLUMN "vista" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "preferencias" ADD CONSTRAINT "preferencias_usuario_id_usuarios_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "registro_de_index" ON "registro" USING btree ("de");--> statement-breakpoint
-- De las ya enviadas no se sabe si el cliente las vio: se dan por vistas, y no se retiran.
UPDATE "cotizaciones" SET "vista" = "enviada" WHERE "estado" = 'enviada' AND "enviada" IS NOT NULL;
