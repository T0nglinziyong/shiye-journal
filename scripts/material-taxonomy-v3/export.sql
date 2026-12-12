SELECT r.user_id,r.store,r.id,r.record,v.revision::text AS revision,v.account_epoch::text AS account_epoch
FROM public.shiye_records r LEFT JOIN public.shiye_revisions v ON r.user_id=v.user_id
WHERE r.store='assets' OR (r.store='trash' AND r.record->>'kind'='asset')
ORDER BY r.user_id,r.store,r.id;
