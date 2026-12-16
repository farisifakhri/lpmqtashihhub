-- Surat hasil sidang (REVISION_RETURN_LETTER) terbit sejak dibuat; samakan data lama yang tersimpan sebagai DRAFT.
UPDATE `official_documents` SET `status` = 'ISSUED', `issued_at` = COALESCE(`issued_at`, `created_at`) WHERE `document_type` = 'REVISION_RETURN_LETTER' AND `status` = 'DRAFT';
