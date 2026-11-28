-- Hash (SHA-256) del contenido del QR fijo que se envía por correo (V67). Con él, el celular del control reconoce ese QR
-- sin servidor: lo descarga al preparar el examen y compara el hash del QR escaneado. Con el hash no se puede fabricar
-- un QR (el contenido lleva 32 bytes aleatorios cifrados). Los QR enviados antes de esta migración no lo tienen: se
-- completa la primera vez que el QR se escanea con conexión, o al regenerarlo.
ALTER TABLE public.estudiante_qr_credencial ADD COLUMN IF NOT EXISTS hash_contenido varchar(64);
