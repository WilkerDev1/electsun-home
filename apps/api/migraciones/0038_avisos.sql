CREATE TABLE "aparatos" (
	"ficha" text PRIMARY KEY NOT NULL,
	"usuario_id" uuid NOT NULL,
	"sesion" text NOT NULL,
	"plataforma" text NOT NULL,
	"puesto" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "avisos" (
	"usuario_id" uuid NOT NULL,
	"llave" text NOT NULL,
	"numero" bigint NOT NULL,
	"que" text NOT NULL,
	"sistema_id" uuid,
	"ref" uuid,
	"datos" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"creado" timestamp with time zone NOT NULL,
	"para" timestamp with time zone NOT NULL,
	"caduca" timestamp with time zone NOT NULL,
	"liberado" timestamp with time zone,
	"empujado" timestamp with time zone,
	"intentos" integer DEFAULT 0 NOT NULL,
	"visto" timestamp with time zone,
	"descartado" timestamp with time zone,
	CONSTRAINT "avisos_usuario_id_llave_pk" PRIMARY KEY("usuario_id","llave")
);
--> statement-breakpoint
CREATE TABLE "sucesos" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "sucesos_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"tabla" text NOT NULL,
	"fila" uuid NOT NULL,
	"antes" jsonb,
	"autor" text
);
--> statement-breakpoint
ALTER TABLE "aparatos" ADD CONSTRAINT "aparatos_usuario_id_usuarios_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "avisos" ADD CONSTRAINT "avisos_usuario_id_usuarios_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "avisos" ADD CONSTRAINT "avisos_sistema_id_sistemas_id_fk" FOREIGN KEY ("sistema_id") REFERENCES "public"."sistemas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "aparatos_usuario_id_index" ON "aparatos" USING btree ("usuario_id");--> statement-breakpoint
CREATE INDEX "aparatos_sesion_index" ON "aparatos" USING btree ("sesion");--> statement-breakpoint
CREATE INDEX "avisos_ref_index" ON "avisos" USING btree ("ref");--> statement-breakpoint
CREATE INDEX "avisos_numero_index" ON "avisos" USING btree ("numero");--> statement-breakpoint
CREATE INDEX "avisos_para_index" ON "avisos" USING btree ("para") WHERE empujado is null and descartado is null;--> statement-breakpoint
-- Lo que puede dar un aviso se apunta en la misma operación que lo provoca, venga del camino que venga. Aquí solo se anota
-- qué fila cambió y cómo estaba: a quién y qué se le dice lo decide el código (src/avisos).
CREATE FUNCTION suceso_de_alerta() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO sucesos (tabla, fila, antes) VALUES ('alertas', NEW.id, CASE WHEN TG_OP = 'UPDATE' THEN jsonb_build_object('gravedad', OLD.gravedad) END);
  RETURN NULL;
END $$;--> statement-breakpoint
CREATE TRIGGER alerta_nueva AFTER INSERT ON alertas FOR EACH ROW
  WHEN (NEW.gravedad = 'critica' OR NEW.asunto = 'apagon') EXECUTE FUNCTION suceso_de_alerta();--> statement-breakpoint
CREATE TRIGGER alerta_cambiada AFTER UPDATE ON alertas FOR EACH ROW
  WHEN ((NEW.gravedad = 'critica' OR NEW.asunto = 'apagon') AND (OLD.hasta IS DISTINCT FROM NEW.hasta OR OLD.gravedad IS DISTINCT FROM NEW.gravedad OR OLD.asunto IS DISTINCT FROM NEW.asunto))
  EXECUTE FUNCTION suceso_de_alerta();--> statement-breakpoint
CREATE FUNCTION suceso_de_visita() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO sucesos (tabla, fila, antes, autor) VALUES ('visitas', NEW.id,
    CASE WHEN TG_OP = 'UPDATE' THEN jsonb_build_object('estado', OLD.estado, 'dia', OLD.dia, 'desde', OLD.dicho_desde, 'hasta', OLD.dicho_hasta,
      'tecnico', OLD.tecnico_id, 'acompanan', OLD.acompanan, 'cancelada', OLD.cancelada IS NOT NULL) END,
    nullif(current_setting('electsun.autor', true), ''));
  RETURN NULL;
END $$;--> statement-breakpoint
CREATE TRIGGER visita_nueva AFTER INSERT ON visitas FOR EACH ROW
  WHEN (NEW.dia IS NOT NULL) EXECUTE FUNCTION suceso_de_visita();--> statement-breakpoint
CREATE TRIGGER visita_cambiada AFTER UPDATE ON visitas FOR EACH ROW
  WHEN (OLD.dia IS DISTINCT FROM NEW.dia OR OLD.dicho_desde IS DISTINCT FROM NEW.dicho_desde OR OLD.dicho_hasta IS DISTINCT FROM NEW.dicho_hasta
    OR OLD.tecnico_id IS DISTINCT FROM NEW.tecnico_id OR OLD.acompanan IS DISTINCT FROM NEW.acompanan OR OLD.cancelada IS DISTINCT FROM NEW.cancelada)
  EXECUTE FUNCTION suceso_de_visita();--> statement-breakpoint
CREATE FUNCTION suceso_de_solicitud() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO sucesos (tabla, fila, autor) VALUES ('solicitudes', NEW.id, nullif(current_setting('electsun.autor', true), ''));
  RETURN NULL;
END $$;--> statement-breakpoint
CREATE TRIGGER solicitud_nueva AFTER INSERT ON solicitudes FOR EACH ROW EXECUTE FUNCTION suceso_de_solicitud();--> statement-breakpoint
CREATE FUNCTION suceso_de_cotizacion() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO sucesos (tabla, fila, antes) VALUES ('cotizaciones', NEW.id, CASE WHEN TG_OP = 'UPDATE' THEN jsonb_build_object('estado', OLD.estado) END);
  RETURN NULL;
END $$;--> statement-breakpoint
CREATE TRIGGER cotizacion_nueva AFTER INSERT ON cotizaciones FOR EACH ROW
  WHEN (NEW.estado <> 'borrador') EXECUTE FUNCTION suceso_de_cotizacion();--> statement-breakpoint
CREATE TRIGGER cotizacion_cambiada AFTER UPDATE ON cotizaciones FOR EACH ROW
  -- La vencida que se reenvía sigue «enviada»: lo que cambia es hasta cuándo vale.
  WHEN (OLD.estado IS DISTINCT FROM NEW.estado OR (NEW.estado = 'enviada' AND OLD.vence IS DISTINCT FROM NEW.vence)) EXECUTE FUNCTION suceso_de_cotizacion();
