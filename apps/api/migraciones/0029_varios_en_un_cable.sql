CREATE TABLE "link_canales" (
	"link_id" text NOT NULL,
	"canal" integer NOT NULL,
	"equipo" jsonb,
	"ultima_lectura" timestamp with time zone,
	CONSTRAINT "link_canales_link_id_canal_pk" PRIMARY KEY("link_id","canal")
);
--> statement-breakpoint
ALTER TABLE "link_canales" ADD CONSTRAINT "link_canales_link_id_links_link_id_fk" FOREIGN KEY ("link_id") REFERENCES "public"."links"("link_id") ON DELETE cascade ON UPDATE no action;