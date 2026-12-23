import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:http/http.dart' as http;
import '../services/auth_service.dart';
import '../services/theme_service.dart';

class IntakeQueueScreen extends StatefulWidget {
  const IntakeQueueScreen({super.key});

  @override
  State<IntakeQueueScreen> createState() => _IntakeQueueScreenState();
}

class _IntakeQueueScreenState extends State<IntakeQueueScreen> {
  bool _loading = true;
  String? _error;
  String _statusFilter = 'ALL';
  List<Map<String, dynamic>> _submissions = [];

  static const _filters = ['ALL', 'NEW', 'FRONT_DESK_REVIEW', 'ROUTED', 'RETURNED'];

  @override
  void initState() {
    super.initState();
    _loadSubmissions();
  }

  Future<void> _loadSubmissions() async {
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
      final query = _statusFilter == 'ALL' ? '' : '?status=$_statusFilter';
      final res = await http
          .get(
            Uri.parse('$serverUrl/api/v1/front-desk/submissions$query'),
            headers: {'Authorization': 'Bearer $token'},
          )
          .timeout(const Duration(seconds: 15));

      if (res.statusCode == 403) {
        throw Exception('I & C Staff, Supervisor, or Director permission required.');
      }
      if (res.statusCode != 200) {
        throw Exception('Failed to load intake queue (${res.statusCode})');
      }
      final data = jsonDecode(res.body);
      final rawList = data is List ? data : (data['items'] as List? ?? []);
      if (mounted) {
        setState(() {
          _submissions = rawList.map((e) => Map<String, dynamic>.from(e as Map)).toList();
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

  Future<void> _reviewSubmission(String id, String decision, {String? notes}) async {
    try {
      final token = await MobileAuthService.instance.getAccessToken();
      final serverUrl = (await MobileAuthService.instance.getServerUrl()).replaceAll(RegExp(r'/+$'), '');
      if (token == null) return;
      final res = await http.patch(
        Uri.parse('$serverUrl/api/v1/front-desk/submissions/$id/review'),
        headers: {
          'Authorization': 'Bearer $token',
          'Content-Type': 'application/json',
        },
        body: jsonEncode({
          'action': decision,
          if (notes != null && notes.trim().isNotEmpty) 'review_notes': notes.trim(),
        }),
      );
      if (res.statusCode == 200) {
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(content: Text('Submission ${decision.toLowerCase()}d.')),
          );
        }
        _loadSubmissions();
      } else {
        throw Exception('Status ${res.statusCode}');
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text('Review failed: $e'),
            backgroundColor: CrbclTokens.statusError,
          ),
        );
      }
    }
  }

  Future<void> _promptReturn(String id) async {
    final controller = TextEditingController();
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Return Submission'),
        content: TextField(
          controller: controller,
          maxLines: 3,
          decoration: const InputDecoration(
            labelText: 'Return reason / notes',
            border: OutlineInputBorder(),
          ),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
          ElevatedButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Return')),
        ],
      ),
    );
    if (confirmed == true) {
      await _reviewSubmission(id, 'RETURN', notes: controller.text);
    }
    controller.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colorScheme = theme.colorScheme;

    return Scaffold(
      appBar: AppBar(
        title: const Text('Intake / Contact Us Queue'),
        actions: [
          IconButton(icon: const Icon(Icons.refresh), onPressed: _loadSubmissions),
        ],
      ),
      body: Column(
        children: [
          SizedBox(
            height: 48,
            child: ListView.separated(
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
              scrollDirection: Axis.horizontal,
              itemCount: _filters.length,
              separatorBuilder: (_, __) => const SizedBox(width: 8),
              itemBuilder: (context, idx) {
                final f = _filters[idx];
                final selected = _statusFilter == f;
                return ChoiceChip(
                  label: Text(f.replaceAll('_', ' '), style: const TextStyle(fontSize: 11.5)),
                  selected: selected,
                  onSelected: (_) {
                    setState(() => _statusFilter = f);
                    _loadSubmissions();
                  },
                );
              },
            ),
          ),
          Expanded(
            child: _loading
                ? const Center(child: CircularProgressIndicator())
                : _error != null
                    ? Center(
                        child: Padding(
                          padding: const EdgeInsets.all(24),
                          child: Column(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              Icon(Icons.inbox_outlined, size: 48, color: colorScheme.outline),
                              const SizedBox(height: 12),
                              Text(_error!, textAlign: TextAlign.center),
                              const SizedBox(height: 12),
                              ElevatedButton(onPressed: _loadSubmissions, child: const Text('Retry')),
                            ],
                          ),
                        ),
                      )
                    : _submissions.isEmpty
                        ? Center(
                            child: Text('No submissions in this queue.', style: theme.textTheme.bodyMedium),
                          )
                        : RefreshIndicator(
                            onRefresh: _loadSubmissions,
                            child: ListView.separated(
                              padding: const EdgeInsets.all(12),
                              itemCount: _submissions.length,
                              separatorBuilder: (_, __) => const SizedBox(height: 10),
                              itemBuilder: (context, i) {
                                final s = _submissions[i];
                                final id = (s['id'] ?? '').toString();
                                final name = (s['applicant_name'] ?? s['full_name'] ?? 'Public Applicant').toString();
                                final st = (s['status'] ?? 'NEW').toString();
                                final urgent = s['is_urgent'] == true;
                                final dept = (s['routed_department'] ?? s['destination_team_name'] ?? '').toString();
                                final canReview = st == 'FRONT_DESK_REVIEW' || st == 'NEW' || st == 'ROUTED';

                                return Card(
                                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                                  child: Padding(
                                    padding: const EdgeInsets.all(14),
                                    child: Column(
                                      crossAxisAlignment: CrossAxisAlignment.start,
                                      children: [
                                        Row(
                                          children: [
                                            Expanded(
                                              child: Text(
                                                name,
                                                style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 15),
                                              ),
                                            ),
                                            if (urgent)
                                              Container(
                                                margin: const EdgeInsets.only(right: 6),
                                                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                                                decoration: BoxDecoration(
                                                  color: CrbclTokens.statusError.withValues(alpha: 0.15),
                                                  borderRadius: BorderRadius.circular(8),
                                                ),
                                                child: Text(
                                                  'URGENT',
                                                  style: TextStyle(
                                                    fontSize: 10,
                                                    fontWeight: FontWeight.bold,
                                                    color: CrbclTokens.statusError,
                                                  ),
                                                ),
                                              ),
                                            Chip(
                                              label: Text(st.replaceAll('_', ' '), style: const TextStyle(fontSize: 10)),
                                              visualDensity: VisualDensity.compact,
                                            ),
                                          ],
                                        ),
                                        if (dept.isNotEmpty) ...[
                                          const SizedBox(height: 4),
                                          Text('Routed: $dept', style: TextStyle(fontSize: 12, color: colorScheme.outline)),
                                        ],
                                        if (canReview && id.isNotEmpty) ...[
                                          const SizedBox(height: 10),
                                          Row(
                                            mainAxisAlignment: MainAxisAlignment.end,
                                            children: [
                                              OutlinedButton(
                                                onPressed: () => _promptReturn(id),
                                                child: const Text('Return'),
                                              ),
                                              const SizedBox(width: 8),
                                              ElevatedButton(
                                                onPressed: () => _reviewSubmission(id, 'APPROVE'),
                                                child: const Text('Approve'),
                                              ),
                                            ],
                                          ),
                                        ],
                                      ],
                                    ),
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
