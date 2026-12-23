import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:http/http.dart' as http;
import '../services/auth_service.dart';

class FamiliesScreen extends StatefulWidget {
  const FamiliesScreen({super.key});

  @override
  State<FamiliesScreen> createState() => _FamiliesScreenState();
}

class _FamiliesScreenState extends State<FamiliesScreen> {
  bool _loading = true;
  String? _error;
  String _search = '';
  List<Map<String, dynamic>> _families = [];

  @override
  void initState() {
    super.initState();
    _loadFamilies();
  }

  Future<void> _loadFamilies() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final token = await MobileAuthService.instance.getAccessToken();
      final serverUrl = (await MobileAuthService.instance.getServerUrl()).replaceAll(RegExp(r'/+$'), '');
      if (token == null || token.isEmpty) {
        throw Exception('Sign in required.');
      }
      final res = await http
          .get(
            Uri.parse('$serverUrl/api/v1/families?limit=100'),
            headers: {'Authorization': 'Bearer $token'},
          )
          .timeout(const Duration(seconds: 15));

      if (res.statusCode != 200) {
        throw Exception('Failed to load families (${res.statusCode})');
      }
      final data = jsonDecode(res.body);
      final rawList = data is List ? data : (data['items'] as List? ?? []);
      if (mounted) {
        setState(() {
          _families = rawList.map((e) => Map<String, dynamic>.from(e as Map)).toList();
          _loading = false;
        });
      }
    } catch (e) {
      if (mounted) {
        setState(() {
          _error = e.toString().replaceFirst('Exception: ', '');
          _loading = false;
        });
      }
    }
  }

  void _openGenogram(Map<String, dynamic> family) {
    Navigator.push(
      context,
      MaterialPageRoute(
        builder: (_) => _FamilyGenogramView(
          familyId: (family['id'] ?? '').toString(),
          familyName: (family['family_name'] ?? 'Family').toString(),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final colorScheme = Theme.of(context).colorScheme;
    final filtered = _families.where((f) {
      if (_search.trim().isEmpty) return true;
      final q = _search.toLowerCase();
      return (f['family_name'] ?? '').toString().toLowerCase().contains(q) ||
          (f['city'] ?? '').toString().toLowerCase().contains(q);
    }).toList();

    return Scaffold(
      appBar: AppBar(
        title: const Text('Families & Genograms'),
        actions: [
          IconButton(icon: const Icon(Icons.refresh), onPressed: _loadFamilies),
        ],
      ),
      body: Column(
        children: [
          Padding(
            padding: const EdgeInsets.all(12),
            child: TextField(
              decoration: const InputDecoration(
                hintText: 'Search families by name or city...',
                prefixIcon: Icon(Icons.search),
                border: OutlineInputBorder(),
                isDense: true,
              ),
              onChanged: (v) => setState(() => _search = v),
            ),
          ),
          Expanded(
            child: _loading
                ? const Center(child: CircularProgressIndicator())
                : _error != null
                    ? Center(
                        child: Column(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Text(_error!, textAlign: TextAlign.center),
                            const SizedBox(height: 12),
                            ElevatedButton(onPressed: _loadFamilies, child: const Text('Retry')),
                          ],
                        ),
                      )
                    : filtered.isEmpty
                        ? const Center(child: Text('No families found.'))
                        : RefreshIndicator(
                            onRefresh: _loadFamilies,
                            child: ListView.separated(
                              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 4),
                              itemCount: filtered.length,
                              separatorBuilder: (_, __) => const SizedBox(height: 8),
                              itemBuilder: (context, i) {
                                final f = filtered[i];
                                final name = (f['family_name'] ?? 'Unnamed Family').toString();
                                final city = (f['city'] ?? 'Regina').toString();
                                final province = (f['province'] ?? 'Saskatchewan').toString();
                                final count = f['total_members'] ?? 0;

                                return Card(
                                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                                  child: ListTile(
                                    leading: CircleAvatar(
                                      backgroundColor: colorScheme.primary.withValues(alpha: 0.12),
                                      child: Icon(Icons.account_tree_outlined, color: colorScheme.primary),
                                    ),
                                    title: Text(name, style: const TextStyle(fontWeight: FontWeight.bold)),
                                    subtitle: Text('$city, $province • $count member(s)'),
                                    trailing: const Icon(Icons.chevron_right),
                                    onTap: () => _openGenogram(f),
                                  ),
                                );
                              },
                            ),
                          ),
          ),
        ],
      ),
    );
  }
}

class _FamilyGenogramView extends StatefulWidget {
  final String familyId;
  final String familyName;

  const _FamilyGenogramView({required this.familyId, required this.familyName});

  @override
  State<_FamilyGenogramView> createState() => _FamilyGenogramViewState();
}

class _FamilyGenogramViewState extends State<_FamilyGenogramView> {
  bool _loading = true;
  String? _error;
  List<Map<String, dynamic>> _nodes = [];
  List<Map<String, dynamic>> _edges = [];

  @override
  void initState() {
    super.initState();
    _loadGenogram();
  }

  Future<void> _loadGenogram() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final token = await MobileAuthService.instance.getAccessToken();
      final serverUrl = (await MobileAuthService.instance.getServerUrl()).replaceAll(RegExp(r'/+$'), '');
      final res = await http
          .get(
            Uri.parse('$serverUrl/api/v1/families/${widget.familyId}/genogram'),
            headers: {'Authorization': 'Bearer $token'},
          )
          .timeout(const Duration(seconds: 15));
      if (res.statusCode != 200) {
        throw Exception('Failed to load genogram (${res.statusCode})');
      }
      final data = jsonDecode(res.body) as Map<String, dynamic>;
      if (mounted) {
        setState(() {
          _nodes = (data['nodes'] as List? ?? []).map((e) => Map<String, dynamic>.from(e as Map)).toList();
          _edges = (data['edges'] as List? ?? []).map((e) => Map<String, dynamic>.from(e as Map)).toList();
          _loading = false;
        });
      }
    } catch (e) {
      if (mounted) {
        setState(() {
          _error = e.toString().replaceFirst('Exception: ', '');
          _loading = false;
        });
      }
    }
  }

  String _genTitle(int gen) {
    if (gen <= -1) return 'Elders / Grandparents';
    if (gen == 0) return 'Parents / Caregivers';
    if (gen == 1) return 'Children / Youth';
    return 'Grandchildren';
  }

  @override
  Widget build(BuildContext context) {
    final nameById = <String, String>{};
    for (final n in _nodes) {
      final d = (n['data'] as Map?) ?? {};
      nameById[(n['id'] ?? '').toString()] = (d['fullName'] ?? 'Member').toString();
    }

    final byGen = <int, List<Map<String, dynamic>>>{-1: [], 0: [], 1: [], 2: []};
    for (final n in _nodes) {
      final d = (n['data'] as Map?) ?? {};
      final g = (d['generation'] is int) ? d['generation'] as int : 1;
      final bucket = g <= -1 ? -1 : (g >= 2 ? 2 : g);
      byGen[bucket]!.add(n);
    }

    return Scaffold(
      appBar: AppBar(
        title: Text('${widget.familyName} — Genogram'),
        actions: [
          IconButton(icon: const Icon(Icons.refresh), onPressed: _loadGenogram),
        ],
      ),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : _error != null
              ? Center(child: Text(_error!))
              : ListView(
                  padding: const EdgeInsets.all(14),
                  children: [
                    for (final gen in [-1, 0, 1, 2])
                      if (byGen[gen]!.isNotEmpty) ...[
                        Padding(
                          padding: const EdgeInsets.symmetric(vertical: 6),
                          child: Text(
                            _genTitle(gen),
                            style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 13),
                          ),
                        ),
                        ...byGen[gen]!.map((n) {
                          final d = (n['data'] as Map?) ?? {};
                          final gender = (d['gender'] ?? 'Unknown').toString();
                          final role = (d['role'] ?? 'Member').toString();
                          final isIdx = d['isIndexClient'] == true;
                          return Card(
                            child: ListTile(
                              leading: Icon(
                                gender == 'Female'
                                    ? Icons.circle_outlined
                                    : gender == 'Male'
                                        ? Icons.crop_square
                                        : Icons.change_history,
                                color: gender == 'Female' ? Colors.pinkAccent : Colors.blueAccent,
                              ),
                              title: Text((d['fullName'] ?? 'Member').toString()),
                              subtitle: Text(
                                [
                                  if ((d['preferredName'] ?? '').toString().isNotEmpty) '"${d['preferredName']}"',
                                  role,
                                  if (d['isDeceased'] == true) 'Deceased',
                                ].join(' • '),
                              ),
                              trailing: isIdx
                                  ? const Chip(label: Text('Index', style: TextStyle(fontSize: 10)))
                                  : null,
                            ),
                          );
                        }),
                        const SizedBox(height: 8),
                      ],
                    if (_edges.isNotEmpty) ...[
                      const Divider(height: 24),
                      const Text('Kinship & Emotional Relationships', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 13)),
                      const SizedBox(height: 6),
                      ..._edges.map((e) {
                        final src = nameById[(e['source'] ?? '').toString()] ?? 'Member';
                        final dst = nameById[(e['target'] ?? '').toString()] ?? 'Member';
                        final label = (e['label'] ?? 'Connected').toString();
                        return ListTile(
                          dense: true,
                          leading: const Icon(Icons.link, size: 18),
                          title: Text('$src → $label → $dst'),
                        );
                      }),
                    ],
                  ],
                ),
    );
  }
}
