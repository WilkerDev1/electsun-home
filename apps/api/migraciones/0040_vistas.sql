CREATE TABLE "plantillas_vista" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"nombre" text NOT NULL,
	"vistas" jsonb NOT NULL,
	"version" integer NOT NULL,
	"usuario_id" uuid,
	"quien" text NOT NULL,
	"cuando" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "plantillas_vista_sistema" (
	"sistema_id" uuid PRIMARY KEY NOT NULL,
	"plantilla_id" uuid NOT NULL,
	"quien" text NOT NULL,
	"cuando" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "vistas_personales" (
	"usuario_id" uuid NOT NULL,
	"vista" text NOT NULL,
	"sistema_id" uuid,
	"cambios" jsonb NOT NULL,
	"version" integer NOT NULL,
	"cuando" timestamp with time zone NOT NULL,
	CONSTRAINT "vistas_personales_una" UNIQUE NULLS NOT DISTINCT("usuario_id","vista","sistema_id")
);
--> statement-breakpoint
CREATE TABLE "vistas_sistema" (
	"sistema_id" uuid NOT NULL,
	"vista" text NOT NULL,
	"cambios" jsonb NOT NULL,
	"version" integer NOT NULL,
	"usuario_id" uuid,
	"quien" text NOT NULL,
	"cuando" timestamp with time zone NOT NULL,
	CONSTRAINT "vistas_sistema_sistema_id_vista_pk" PRIMARY KEY("sistema_id","vista")
);
--> statement-breakpoint
ALTER TABLE "plantillas_vista" ADD CONSTRAINT "plantillas_vista_usuario_id_usuarios_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plantillas_vista_sistema" ADD CONSTRAINT "plantillas_vista_sistema_sistema_id_sistemas_id_fk" FOREIGN KEY ("sistema_id") REFERENCES "public"."sistemas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plantillas_vista_sistema" ADD CONSTRAINT "plantillas_vista_sistema_plantilla_id_plantillas_vista_id_fk" FOREIGN KEY ("plantilla_id") REFERENCES "public"."plantillas_vista"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vistas_personales" ADD CONSTRAINT "vistas_personales_usuario_id_usuarios_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vistas_personales" ADD CONSTRAINT "vistas_personales_sistema_id_sistemas_id_fk" FOREIGN KEY ("sistema_id") REFERENCES "public"."sistemas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vistas_sistema" ADD CONSTRAINT "vistas_sistema_sistema_id_sistemas_id_fk" FOREIGN KEY ("sistema_id") REFERENCES "public"."sistemas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vistas_sistema" ADD CONSTRAINT "vistas_sistema_usuario_id_usuarios_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "plantillas_vista_sistema_plantilla_id_index" ON "plantillas_vista_sistema" USING btree ("plantilla_id");