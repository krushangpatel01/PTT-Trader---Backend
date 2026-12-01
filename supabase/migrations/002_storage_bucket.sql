-- Optional Supabase Storage Bucket for Trade Chart Screenshots
-- Users can upload Before/After trade chart images to 'trade-screenshots/{user_id}/{trade_id}/...'

INSERT INTO storage.buckets (id, name, public)
VALUES ('trade-screenshots', 'trade-screenshots', FALSE)
ON CONFLICT (id) DO NOTHING;

CREATE POLICY "trade_screenshots_bucket_select"
  ON storage.objects FOR SELECT
  USING (
    bucket_id = 'trade-screenshots'
    AND auth.uid()::text = (storage.foldername(name))[1]
  );

CREATE POLICY "trade_screenshots_bucket_insert"
  ON storage.objects FOR INSERT
  WITH CHECK (
    bucket_id = 'trade-screenshots'
    AND auth.uid()::text = (storage.foldername(name))[1]
  );

CREATE POLICY "trade_screenshots_bucket_delete"
  ON storage.objects FOR DELETE
  USING (
    bucket_id = 'trade-screenshots'
    AND auth.uid()::text = (storage.foldername(name))[1]
  );
