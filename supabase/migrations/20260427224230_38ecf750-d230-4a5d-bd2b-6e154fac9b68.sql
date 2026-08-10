CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
declare
  v_ref text := upper(coalesce(new.raw_user_meta_data->>'ref_code',''));
  v_referrer uuid;
begin
  insert into public.profiles (id, display_name, phone)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'display_name', split_part(new.email, '@', 1)),
    new.raw_user_meta_data->>'phone'
  );
  insert into public.user_roles (user_id, role) values (new.id, 'user');
  if v_ref <> '' then
    select id into v_referrer from public.profiles where referral_code = v_ref limit 1;
    if v_referrer is not null and v_referrer <> new.id then
      update public.profiles set referred_by = v_referrer where id = new.id;
      insert into public.referrals (referrer_id, referee_id) values (v_referrer, new.id)
        on conflict (referee_id) do nothing;
    end if;
  end if;
  return new;
end;
$function$;