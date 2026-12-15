-- Contraseña de acceso cambiable desde la app (Configuración -> Cambiar contraseña).
--
-- Ejecutar una sola vez en Supabase: SQL Editor -> pegar todo -> Run.
--
-- Cómo funciona:
--   * Mientras no se cambie la contraseña desde la app, sigue valiendo la de Vercel (VITE_APP_PASSWORD).
--   * Al cambiarla, se guarda solo un hash (bcrypt) en public.acceso, y desde ese momento
--     la contraseña de Vercel deja de usarse.
--   * La tabla no tiene políticas: la app NO puede leerla ni escribirla directamente,
--     solo puede llamar a las dos funciones de abajo.

create extension if not exists pgcrypto with schema extensions;

create table if not exists public.acceso (
  id integer primary key default 1,
  password_hash text not null,
  updated_at timestamptz not null default now(),
  constraint acceso_una_sola_fila check (id = 1)
);

alter table public.acceso enable row level security;
revoke all on public.acceso from anon, authenticated;

-- Devuelve true/false si ya hay una contraseña guardada, o null si todavía no
-- (en ese caso la app usa la contraseña inicial de Vercel).
create or replace function public.verificar_contrasena(p_clave text)
returns boolean
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_hash text;
begin
  select password_hash into v_hash from public.acceso where id = 1;
  if v_hash is null then
    return null;
  end if;
  return v_hash = crypt(coalesce(p_clave, ''), v_hash);
end;
$$;

-- Cambia la contraseña. Si ya hay una guardada, exige la actual.
-- La primera vez (sin contraseña guardada) la app ya comprobó la de Vercel.
create or replace function public.cambiar_contrasena(p_actual text, p_nueva text)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_hash text;
begin
  if p_nueva is null or length(p_nueva) < 6 then
    raise exception 'CLAVE_NUEVA_CORTA';
  end if;

  select password_hash into v_hash from public.acceso where id = 1;

  if v_hash is not null and v_hash <> crypt(coalesce(p_actual, ''), v_hash) then
    raise exception 'CLAVE_ACTUAL_INCORRECTA';
  end if;

  insert into public.acceso (id, password_hash, updated_at)
  values (1, crypt(p_nueva, gen_salt('bf', 10)), now())
  on conflict (id) do update
    set password_hash = excluded.password_hash,
        updated_at = now();
end;
$$;

revoke all on function public.verificar_contrasena(text) from public;
revoke all on function public.cambiar_contrasena(text, text) from public;
grant execute on function public.verificar_contrasena(text) to anon, authenticated;
grant execute on function public.cambiar_contrasena(text, text) to anon, authenticated;
