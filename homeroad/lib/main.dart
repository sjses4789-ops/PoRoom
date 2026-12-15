import 'package:flutter/material.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import 'src/app_state.dart';
import 'src/config.dart';
import 'src/repo.dart';
import 'src/root.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  Repo? repo;
  if (hasBackend) {
    await Supabase.initialize(
      url: supabaseUrl,
      publishableKey: supabaseAnonKey,
    );
    repo = Repo(Supabase.instance.client);
  }
  runApp(HomeRoadApp(repo: repo));
}

class HomeRoadApp extends StatefulWidget {
  const HomeRoadApp({super.key, this.repo});
  final Repo? repo;
  @override
  State<HomeRoadApp> createState() => _HomeRoadAppState();
}

class _HomeRoadAppState extends State<HomeRoadApp> {
  late final state = AppState(repo: widget.repo);

  @override
  void dispose() {
    state.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => MaterialApp(
    title: '집으로',
    debugShowCheckedModeBanner: false,
    theme: ThemeData(
      colorSchemeSeed: const Color(0xFF3D8BFD),
      useMaterial3: true,
    ),
    home: Root(state: state),
  );
}
