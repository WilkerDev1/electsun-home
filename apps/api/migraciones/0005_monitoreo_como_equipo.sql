CREATE TABLE "link_cortes" (
	"link_id" text NOT NULL,
	"sistema_id" uuid NOT NULL,
	"desde" timestamp with time zone NOT NULL,
	"hasta" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "ordenes_link" (
	"id" uuid PRIMARY KEY NOT NULL,
	"link_id" text NOT NULL,
	"sistema_id" uuid NOT NULL,
	"usuario_id" uuid,
	"quien" text NOT NULL,
	"accion" text NOT NULL,
	"segundos" integer,
	"pedido" timestamp with time zone NOT NULL,
	"respondido" timestamp with time zone,
	"ok" boolean,
	"error" text
);
--> statement-breakpoint
ALTER TABLE "links" ADD COLUMN "registrado_desde" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "link_cortes" ADD CONSTRAINT "link_cortes_link_id_links_link_id_fk" FOREIGN KEY ("link_id") REFERENCES "public"."links"("link_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "link_cortes" ADD CONSTRAINT "link_cortes_sistema_id_sistemas_id_fk" FOREIGN KEY ("sistema_id") REFERENCES "public"."sistemas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ordenes_link" ADD CONSTRAINT "ordenes_link_sistema_id_sistemas_id_fk" FOREIGN KEY ("sistema_id") REFERENCES "public"."sistemas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ordenes_link" ADD CONSTRAINT "ordenes_link_usuario_id_usuarios_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "link_cortes_link_id_sistema_id_desde_index" ON "link_cortes" USING btree ("link_id","sistema_id","desde");--> statement-breakpoint
CREATE UNIQUE INDEX "link_cortes_abierto_unico" ON "link_cortes" USING btree ("link_id") WHERE hasta is null;--> statement-breakpoint
CREATE INDEX "ordenes_link_sistema_id_pedido_index" ON "ordenes_link" USING btree ("sistema_id","pedido");