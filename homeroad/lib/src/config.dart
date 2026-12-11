/// 빌드 시 주입: flutter run --dart-define=SUPABASE_URL=... --dart-define=SUPABASE_ANON_KEY=...
const supabaseUrl = String.fromEnvironment('SUPABASE_URL');
const supabaseAnonKey = String.fromEnvironment('SUPABASE_ANON_KEY');
bool get hasBackend => supabaseUrl.isNotEmpty && supabaseAnonKey.isNotEmpty;
