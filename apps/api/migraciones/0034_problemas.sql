CREATE TABLE "problemas" (
	"id" uuid PRIMARY KEY NOT NULL,
	"usuario_id" uuid,
	"quien" text NOT NULL,
	"rol" text NOT NULL,
	"texto" text NOT NULL,
	"pantalla" text NOT NULL,
	"sistema_id" uuid,
	"visita_id" uuid,
	"cuando" timestamp with time zone NOT NULL,
	"recibido" timestamp with time zone NOT NULL,
	"aparato" jsonb NOT NULL,
	"errores" jsonb NOT NULL,
	"archivo" text,
	"sha256" text,
	"arreglado" timestamp with time zone,
	"arreglado_por" text
);
--> statement-breakpoint
ALTER TABLE "problemas" ADD CONSTRAINT "problemas_usuario_id_usuarios_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "problemas_cuando_index" ON "problemas" USING btree ("cuando");--> statement-breakpoint
CREATE INDEX "problemas_usuario_id_recibido_index" ON "problemas" USING btree ("usuario_id","recibido");