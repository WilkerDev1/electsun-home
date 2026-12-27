-- Los avisos guardados pasan al lenguaje de ahora. Primero las visitas que copiaron el título de su aviso (hace falta
-- el título viejo para reconocerlo) y las que se llevaron la frase del momento. Lo que escribió una persona no se toca.
UPDATE "visitas" AS v SET "motivo" = n.nuevo FROM "alertas" AS a, (VALUES
  ('Se fue la luz', 'Sin red eléctrica'),
  ('La luz de la calle llega mal', 'Tensión de red fuera de rango'),
  ('No podemos leer el inversor', 'Sin comunicación con el inversor'),
  ('Queda poca batería', 'Batería baja'),
  ('Parece que se acabó la batería', 'Batería posiblemente agotada'),
  ('La batería está muy caliente', 'Temperatura alta en la batería'),
  ('Batería caliente', 'Temperatura alta en la batería'),
  ('El inversor está muy caliente', 'Temperatura alta en el inversor'),
  ('Inversor caliente', 'Temperatura alta en el inversor'),
  ('El inversor no lee la batería', 'Sin lectura de la batería'),
  ('Aviso sobre la calle', 'Aviso de la red'),
  ('El equipo detectado no es el registrado', 'Equipo distinto al registrado')
) AS n(viejo, nuevo) WHERE v."alerta_id" = a."id" AND v."motivo" = n.viejo;--> statement-breakpoint
UPDATE "visitas" SET "motivo" =
  replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace("motivo",
    'Se fue la luz y parece que se acabó la batería', 'Sin red eléctrica. Batería posiblemente agotada'),
    'Se fue la luz y no queda batería', 'Sin red eléctrica y batería agotada'),
    'Se fue la luz y queda poca batería', 'Sin red eléctrica y batería baja'),
    'Se fue la luz', 'Sin red eléctrica'),
    '. Vas con ', '. Con '),
    '. Va con ', '. Con '),
    'Con el sol y la batería', 'Con energía solar y la batería'),
    'Hay luz en la calle, pero el inversor va por su cuenta', 'Hay red, pero el inversor no está conectado'),
    'Hay luz en la calle, pero no queda batería', 'Desconectado de la red. Batería agotada'),
    'Hay luz en la calle, pero queda poca batería', 'Desconectado de la red. Batería baja'),
    'Se acabó la batería', 'Batería agotada')
WHERE "alerta_id" IS NOT NULL AND ("motivo" ~ '^Se fue la luz($|\. (Va con |Vas con |.+ sigue con |.+ está sin energía)| y (parece que se acabó la|no queda|queda poca) batería)'
  OR "motivo" ~ '^Hay luz en la calle, pero (el inversor va por su cuenta$|no queda batería$|queda poca batería)' OR "motivo" = 'Se acabó la batería');--> statement-breakpoint
UPDATE "visitas" SET "motivo" = regexp_replace("motivo", '^Hay luz en la calle, pero .+ va con (el sol y la batería|el sol|la batería|la planta eléctrica)$', 'Hay red, pero el inversor no está conectado. Con \1')
WHERE "alerta_id" IS NOT NULL AND "motivo" ~ '^Hay luz en la calle, pero .+ va con (el sol y la batería|el sol|la batería|la planta eléctrica)$';--> statement-breakpoint
UPDATE "visitas" SET "motivo" = replace(replace("motivo", 'no está conectado. Con el sol y la batería', 'no está conectado. Con energía solar y la batería'), 'no está conectado. Con el sol', 'no está conectado. Con energía solar')
WHERE "alerta_id" IS NOT NULL AND "motivo" LIKE 'Hay red, pero el inversor no está conectado. Con el sol%';--> statement-breakpoint
UPDATE "alertas" SET "titulo" = CASE WHEN "hasta" IS NULL THEN 'Sin red eléctrica' ELSE 'Corte de red' END
WHERE "asunto" = 'apagon' AND "titulo" = 'Se fue la luz';--> statement-breakpoint
UPDATE "alertas" SET "titulo" = 'Inversor desconectado de la red'
WHERE "asunto" = 'suelto_de_calle' AND "titulo" LIKE 'Hay luz en la calle, pero %';--> statement-breakpoint
UPDATE "alertas" AS a SET "titulo" = n.nuevo FROM (VALUES
  ('La luz de la calle llega mal', 'Tensión de red fuera de rango'),
  ('No podemos leer el inversor', 'Sin comunicación con el inversor'),
  ('Queda poca batería', 'Batería baja'),
  ('Parece que se acabó la batería', 'Batería posiblemente agotada'),
  ('La batería está muy caliente', 'Temperatura alta en la batería'),
  ('Batería caliente', 'Temperatura alta en la batería'),
  ('El inversor está muy caliente', 'Temperatura alta en el inversor'),
  ('Inversor caliente', 'Temperatura alta en el inversor'),
  ('El inversor no lee la batería', 'Sin lectura de la batería'),
  ('Aviso sobre la calle', 'Aviso de la red'),
  ('El equipo detectado no es el registrado', 'Equipo distinto al registrado')
) AS n(viejo, nuevo) WHERE a."titulo" = n.viejo;--> statement-breakpoint
UPDATE "alertas" SET "titulo" = regexp_replace("titulo", ' no contestan?$', ' sin comunicación'),
  "detalle" = replace("detalle", 'Los demás sí. Lo que', 'Los demás sí responden. Lo que')
WHERE "codigo" = 'inversor_sin_lectura';--> statement-breakpoint
UPDATE "alertas" SET "detalle" = replace("detalle", 'El voltaje está fuera de lo normal.', 'La tensión está fuera del rango normal.')
WHERE "asunto" = 'voltaje_calle' AND "detalle" LIKE '%El voltaje está fuera de lo normal.%';--> statement-breakpoint
UPDATE "alertas" AS a SET "detalle" = n.nuevo FROM (VALUES
  ('Que tenga aire y no le dé el sol.', 'Revisa que esté ventilada y sin sol directo.'),
  ('Revisa que tenga ventilación y no le dé el sol.', 'Revisa que esté ventilada y sin sol directo.'),
  ('Revisa que tenga aire libre.', 'Revisa que esté ventilado.'),
  ('Revisa que tenga ventilación libre.', 'Revisa que esté ventilado.'),
  ('Queda poca carga. Reduce el consumo si no hay luz de la calle.', 'Queda poca carga. Reduce el consumo si no hay red eléctrica.')
) AS n(viejo, nuevo) WHERE a."detalle" = n.viejo;--> statement-breakpoint
UPDATE "alertas" SET "detalle" = replace(replace(replace("detalle",
  'sin que la casa cambiara lo que gasta.', 'sin cambios en el consumo.'),
  ' se fue la luz.', ' se cortó la red.'),
  ' el inversor se soltó de la calle.', ' el inversor se desconectó de la red.')
WHERE "codigo" = 'red.golpe';
--> statement-breakpoint
-- Lo que sale de la plantilla del mantenimiento: la que lleva guardada cada visita, los hallazgos que nacieron de ella y el motivo de las visitas que los copiaron.
UPDATE "visitas" SET "plantilla" = replace(replace(replace(replace("plantilla"::text,
    'Sin luz de la calle, marca', 'Sin red eléctrica, marca'),
    'El voltaje de la calle está fuera de lo normal', 'Tensión de red fuera de rango'),
    'Las cargas se apagaron al faltar la calle', 'Las cargas se apagaron al faltar la red'),
    'El inversor se calienta demasiado', 'Temperatura alta en el inversor')::jsonb
WHERE "plantilla"::text ~ 'Sin luz de la calle, marca|El voltaje de la calle está|al faltar la calle|El inversor se calienta demasiado';--> statement-breakpoint
UPDATE "visitas" AS v SET "motivo" = n.nuevo FROM (VALUES
  ('El voltaje de la calle está fuera de lo normal', 'Tensión de red fuera de rango'),
  ('Las cargas se apagaron al faltar la calle', 'Las cargas se apagaron al faltar la red'),
  ('El inversor se calienta demasiado', 'Temperatura alta en el inversor')
) AS n(viejo, nuevo) WHERE v."hallazgo_id" IS NOT NULL AND v."motivo" = n.viejo;--> statement-breakpoint
UPDATE "hallazgos" AS h SET "titulo" = n.nuevo FROM (VALUES
  ('El voltaje de la calle está fuera de lo normal', 'Tensión de red fuera de rango'),
  ('Las cargas se apagaron al faltar la calle', 'Las cargas se apagaron al faltar la red'),
  ('El inversor se calienta demasiado', 'Temperatura alta en el inversor')
) AS n(viejo, nuevo) WHERE h."titulo" = n.viejo;
