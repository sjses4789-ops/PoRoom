import 'package:flutter/material.dart';
import 'src/app_state.dart';
import 'src/dashboard.dart';

void main() => runApp(const HomeRoadApp());

class HomeRoadApp extends StatefulWidget {
  const HomeRoadApp({super.key});
  @override
  State<HomeRoadApp> createState() => _HomeRoadAppState();
}

class _HomeRoadAppState extends State<HomeRoadApp> {
  final state = AppState();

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
        home: Dashboard(state: state),
      );
}
