CREATE TABLE "alertas" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"sistema_id" uuid NOT NULL,
	"codigo" text NOT NULL,
	"clase" text NOT NULL,
	"gravedad" text NOT NULL,
	"titulo" text NOT NULL,
	"detalle" text NOT NULL,
	"accion" text DEFAULT 'ninguna' NOT NULL,
	"tecnico" text,
	"desde" timestamp with time zone NOT NULL,
	"hasta" timestamp with time zone,
	"veces" integer DEFAULT 1 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "asignaciones" (
	"sistema_id" uuid NOT NULL,
	"tecnico_id" uuid NOT NULL,
	CONSTRAINT "asignaciones_sistema_id_tecnico_id_pk" PRIMARY KEY("sistema_id","tecnico_id")
);
--> statement-breakpoint
CREATE TABLE "clientes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"nombre" text NOT NULL,
	"correo" text,
	"telefono" text
);
--> statement-breakpoint
CREATE TABLE "cotizaciones" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"numero" text NOT NULL,
	"sistema_id" uuid NOT NULL,
	"visita_id" uuid,
	"moneda" text NOT NULL,
	"lineas" jsonb NOT NULL,
	"subtotal" double precision NOT NULL,
	"impuesto" double precision NOT NULL,
	"total" double precision NOT NULL,
	"motivo" text NOT NULL,
	"estado" text NOT NULL,
	"vence" date NOT NULL,
	"retorno_anios" double precision,
	"hallazgo_id" uuid,
	"cubierto" text,
	CONSTRAINT "cotizaciones_numero_unique" UNIQUE("numero")
);
--> statement-breakpoint
CREATE TABLE "crudo" (
	"sistema_id" uuid NOT NULL,
	"ts" timestamp with time zone NOT NULL,
	"origen" text NOT NULL,
	"valores" jsonb NOT NULL,
	"fallidas" jsonb NOT NULL,
	CONSTRAINT "crudo_sistema_id_ts_pk" PRIMARY KEY("sistema_id","ts")
);
--> statement-breakpoint
CREATE TABLE "cubos" (
	"sistema_id" uuid NOT NULL,
	"ts" timestamp with time zone NOT NULL,
	"pv" double precision,
	"carga" double precision,
	"red" double precision,
	"bateria" double precision,
	"soc" double precision,
	"contadores" jsonb DEFAULT '{}'::jsonb NOT NULL,
	CONSTRAINT "cubos_sistema_id_ts_pk" PRIMARY KEY("sistema_id","ts")
);
--> statement-breakpoint
CREATE TABLE "diarios" (
	"sistema_id" uuid NOT NULL,
	"dia" date NOT NULL,
	"pv" double precision,
	"carga" double precision,
	"importada" double precision,
	"exportada" double precision,
	"carga_bateria" double precision,
	"descarga_bateria" double precision,
	"origen_solar" double precision,
	"origen_bateria" double precision,
	"origen_red" double precision,
	"cobertura" double precision NOT NULL,
	CONSTRAINT "diarios_sistema_id_dia_pk" PRIMARY KEY("sistema_id","dia")
);
--> statement-breakpoint
CREATE TABLE "equipos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"sistema_id" uuid NOT NULL,
	"catalogo_id" text,
	"tipo" text NOT NULL,
	"marca" text NOT NULL,
	"modelo" text NOT NULL,
	"cantidad" integer NOT NULL,
	"serie" text,
	"instalado" date,
	"garantias" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"notas" text,
	"orden" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "escaneos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"sistema_id" uuid NOT NULL,
	"resultado" jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "facturas" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"numero" text NOT NULL,
	"sistema_id" uuid NOT NULL,
	"visita_id" uuid,
	"moneda" text NOT NULL,
	"lineas" jsonb NOT NULL,
	"subtotal" double precision NOT NULL,
	"impuesto" double precision NOT NULL,
	"total" double precision NOT NULL,
	"estado" text NOT NULL,
	"emitida" date NOT NULL,
	"cotizacion_id" uuid,
	CONSTRAINT "facturas_numero_unique" UNIQUE("numero")
);
--> statement-breakpoint
CREATE TABLE "fotos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"visita_id" uuid NOT NULL,
	"hallazgo_id" uuid,
	"campo" text,
	"tipo" text NOT NULL,
	"rotulo" text NOT NULL,
	"tomada" timestamp with time zone NOT NULL,
	"sha256" text NOT NULL,
	"archivo" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "hallazgos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"visita_id" uuid NOT NULL,
	"tipo" text NOT NULL,
	"severidad" text NOT NULL,
	"titulo" text NOT NULL,
	"descripcion" text NOT NULL,
	"estado" text DEFAULT 'abierto' NOT NULL,
	"campo" text
);
--> statement-breakpoint
CREATE TABLE "links" (
	"link_id" text PRIMARY KEY NOT NULL,
	"clave_hash" text NOT NULL,
	"codigo_hash" text NOT NULL,
	"sistema_id" uuid,
	"metodo" text,
	"en_linea" boolean DEFAULT false NOT NULL,
	"estado" jsonb,
	"equipo" jsonb,
	"ultima_lectura" timestamp with time zone,
	"visto" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "saludes" (
	"sistema_id" uuid NOT NULL,
	"dia" date NOT NULL,
	"puntaje" double precision NOT NULL,
	CONSTRAINT "saludes_sistema_id_dia_pk" PRIMARY KEY("sistema_id","dia")
);
--> statement-breakpoint
CREATE TABLE "sesiones" (
	"token_hash" text PRIMARY KEY NOT NULL,
	"usuario_id" uuid NOT NULL,
	"vence" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sistemas" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"cliente_id" uuid NOT NULL,
	"nombre" text NOT NULL,
	"tipo" text NOT NULL,
	"escena" text DEFAULT 'casa' NOT NULL,
	"sector" text NOT NULL,
	"latitud" double precision NOT NULL,
	"longitud" double precision NOT NULL,
	"zona_horaria" text DEFAULT 'America/Santo_Domingo' NOT NULL,
	"instalado" date,
	"tarifa_kwh" double precision,
	"contrato" jsonb,
	"planta_emulada" text
);
--> statement-breakpoint
CREATE TABLE "solicitudes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"sistema_id" uuid NOT NULL,
	"tipo" text NOT NULL,
	"detalle" text NOT NULL,
	"creada" timestamp with time zone NOT NULL,
	"estado" text DEFAULT 'enviada' NOT NULL,
	"alerta_id" uuid,
	"equipo_id" uuid
);
--> statement-breakpoint
CREATE TABLE "strings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"sistema_id" uuid NOT NULL,
	"mppt" integer NOT NULL,
	"nombre" text NOT NULL,
	"panel_id" uuid NOT NULL,
	"en_serie" integer NOT NULL,
	"azimut" double precision,
	"inclinacion" double precision
);
--> statement-breakpoint
CREATE TABLE "ultimos" (
	"sistema_id" uuid PRIMARY KEY NOT NULL,
	"ts" timestamp with time zone NOT NULL,
	"origen" text NOT NULL,
	"ritmo" integer NOT NULL,
	"fallidas" jsonb NOT NULL,
	"valores" jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "usuarios" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"nombre" text NOT NULL,
	"correo" text NOT NULL,
	"rol" text NOT NULL,
	"clave_hash" text NOT NULL,
	"cliente_id" uuid,
	CONSTRAINT "usuarios_correo_unique" UNIQUE("correo")
);
--> statement-breakpoint
CREATE TABLE "visitas" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"sistema_id" uuid NOT NULL,
	"tipo" text NOT NULL,
	"estado" text NOT NULL,
	"programada" timestamp with time zone NOT NULL,
	"cerrada" timestamp with time zone,
	"tecnico_id" uuid,
	"plantilla" jsonb NOT NULL,
	"respuestas" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"resumen" text,
	"salud_calculada" jsonb,
	"salud" double precision,
	"motivo_ajuste" text,
	"lectura" jsonb,
	"proxima" date,
	"motivo" text,
	"alerta_id" uuid,
	"solicitud_id" uuid,
	"hallazgo_id" uuid
);
--> statement-breakpoint
ALTER TABLE "alertas" ADD CONSTRAINT "alertas_sistema_id_sistemas_id_fk" FOREIGN KEY ("sistema_id") REFERENCES "public"."sistemas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "asignaciones" ADD CONSTRAINT "asignaciones_sistema_id_sistemas_id_fk" FOREIGN KEY ("sistema_id") REFERENCES "public"."sistemas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "asignaciones" ADD CONSTRAINT "asignaciones_tecnico_id_usuarios_id_fk" FOREIGN KEY ("tecnico_id") REFERENCES "public"."usuarios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cotizaciones" ADD CONSTRAINT "cotizaciones_sistema_id_sistemas_id_fk" FOREIGN KEY ("sistema_id") REFERENCES "public"."sistemas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cotizaciones" ADD CONSTRAINT "cotizaciones_visita_id_visitas_id_fk" FOREIGN KEY ("visita_id") REFERENCES "public"."visitas"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cotizaciones" ADD CONSTRAINT "cotizaciones_hallazgo_id_hallazgos_id_fk" FOREIGN KEY ("hallazgo_id") REFERENCES "public"."hallazgos"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "crudo" ADD CONSTRAINT "crudo_sistema_id_sistemas_id_fk" FOREIGN KEY ("sistema_id") REFERENCES "public"."sistemas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cubos" ADD CONSTRAINT "cubos_sistema_id_sistemas_id_fk" FOREIGN KEY ("sistema_id") REFERENCES "public"."sistemas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "diarios" ADD CONSTRAINT "diarios_sistema_id_sistemas_id_fk" FOREIGN KEY ("sistema_id") REFERENCES "public"."sistemas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "equipos" ADD CONSTRAINT "equipos_sistema_id_sistemas_id_fk" FOREIGN KEY ("sistema_id") REFERENCES "public"."sistemas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "escaneos" ADD CONSTRAINT "escaneos_sistema_id_sistemas_id_fk" FOREIGN KEY ("sistema_id") REFERENCES "public"."sistemas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "facturas" ADD CONSTRAINT "facturas_sistema_id_sistemas_id_fk" FOREIGN KEY ("sistema_id") REFERENCES "public"."sistemas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "facturas" ADD CONSTRAINT "facturas_visita_id_visitas_id_fk" FOREIGN KEY ("visita_id") REFERENCES "public"."visitas"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "facturas" ADD CONSTRAINT "facturas_cotizacion_id_cotizaciones_id_fk" FOREIGN KEY ("cotizacion_id") REFERENCES "public"."cotizaciones"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fotos" ADD CONSTRAINT "fotos_visita_id_visitas_id_fk" FOREIGN KEY ("visita_id") REFERENCES "public"."visitas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hallazgos" ADD CONSTRAINT "hallazgos_visita_id_visitas_id_fk" FOREIGN KEY ("visita_id") REFERENCES "public"."visitas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "links" ADD CONSTRAINT "links_sistema_id_sistemas_id_fk" FOREIGN KEY ("sistema_id") REFERENCES "public"."sistemas"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "saludes" ADD CONSTRAINT "saludes_sistema_id_sistemas_id_fk" FOREIGN KEY ("sistema_id") REFERENCES "public"."sistemas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sesiones" ADD CONSTRAINT "sesiones_usuario_id_usuarios_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sistemas" ADD CONSTRAINT "sistemas_cliente_id_clientes_id_fk" FOREIGN KEY ("cliente_id") REFERENCES "public"."clientes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "solicitudes" ADD CONSTRAINT "solicitudes_sistema_id_sistemas_id_fk" FOREIGN KEY ("sistema_id") REFERENCES "public"."sistemas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "solicitudes" ADD CONSTRAINT "solicitudes_alerta_id_alertas_id_fk" FOREIGN KEY ("alerta_id") REFERENCES "public"."alertas"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "solicitudes" ADD CONSTRAINT "solicitudes_equipo_id_equipos_id_fk" FOREIGN KEY ("equipo_id") REFERENCES "public"."equipos"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "strings" ADD CONSTRAINT "strings_sistema_id_sistemas_id_fk" FOREIGN KEY ("sistema_id") REFERENCES "public"."sistemas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "strings" ADD CONSTRAINT "strings_panel_id_equipos_id_fk" FOREIGN KEY ("panel_id") REFERENCES "public"."equipos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ultimos" ADD CONSTRAINT "ultimos_sistema_id_sistemas_id_fk" FOREIGN KEY ("sistema_id") REFERENCES "public"."sistemas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "usuarios" ADD CONSTRAINT "usuarios_cliente_id_clientes_id_fk" FOREIGN KEY ("cliente_id") REFERENCES "public"."clientes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "visitas" ADD CONSTRAINT "visitas_sistema_id_sistemas_id_fk" FOREIGN KEY ("sistema_id") REFERENCES "public"."sistemas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "visitas" ADD CONSTRAINT "visitas_tecnico_id_usuarios_id_fk" FOREIGN KEY ("tecnico_id") REFERENCES "public"."usuarios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "visitas" ADD CONSTRAINT "visitas_alerta_id_alertas_id_fk" FOREIGN KEY ("alerta_id") REFERENCES "public"."alertas"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "alertas_sistema_id_codigo_index" ON "alertas" USING btree ("sistema_id","codigo");--> statement-breakpoint
CREATE UNIQUE INDEX "alertas_abierta_unica" ON "alertas" USING btree ("sistema_id","codigo") WHERE hasta is null;--> statement-breakpoint
CREATE UNIQUE INDEX "links_sistema_id_index" ON "links" USING btree ("sistema_id");--> statement-breakpoint
CREATE INDEX "visitas_sistema_id_index" ON "visitas" USING btree ("sistema_id");