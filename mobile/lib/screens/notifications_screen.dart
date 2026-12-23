import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:http/http.dart' as http;
import '../services/auth_service.dart';
import '../services/theme_service.dart';

class NotificationsScreen extends StatefulWidget {
  const NotificationsScreen({super.key});

  @override
  State<NotificationsScreen> createState() => _NotificationsScreenState();
}

class _NotificationsScreenState extends State<NotificationsScreen> {
  bool _loading = true;
  String? _error;
  List<Map<String, dynamic>> _items = [];

  @override
  void initState() {
    super.initState();
    _loadNotifications();
  }

  Future<void> _loadNotifications() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final token = await MobileAuthService.instance.getAccessToken();
      final serverUrl = (await MobileAuthService.instance.getServerUrl()).replaceAll(RegExp(r'/+$'), '');
      if (token == null || token.isEmpty) {
        throw Exception('Sign in required to load notifications.');
      }
      final res = await http
          .get(
            Uri.parse('$serverUrl/api/v1/notifications?limit=50'),
            headers: {'Authorization': 'Bearer $token'},
          )
          .timeout(const Duration(seconds: 15));

      if (res.statusCode != 200) {
        throw Exception('Failed to load notifications (${res.statusCode})');
      }
      final data = jsonDecode(res.body);
      final rawList = data is List ? data : (data['items'] as List? ?? []);
      if (mounted) {
        setState(() {
          _items = rawList.map((e) => Map<String, dynamic>.from(e as Map)).toList();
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

  Future<void> _markRead(String id) async {
    try {
      final token = await MobileAuthService.instance.getAccessToken();
      final serverUrl = (await MobileAuthService.instance.getServerUrl()).replaceAll(RegExp(r'/+$'), '');
      if (token == null) return;
      await http.post(
        Uri.parse('$serverUrl/api/v1/notifications/$id/read'),
        headers: {'Authorization': 'Bearer $token'},
      );
      setState(() {
        for (final item in _items) {
          if (item['id']?.toString() == id) {
            item['is_read'] = true;
          }
        }
      });
    } catch (_) {}
  }

  Future<void> _markAllRead() async {
    try {
      final token = await MobileAuthService.instance.getAccessToken();
      final serverUrl = (await MobileAuthService.instance.getServerUrl()).replaceAll(RegExp(r'/+$'), '');
      if (token == null) return;
      await http.post(
        Uri.parse('$serverUrl/api/v1/notifications/read-all'),
        headers: {'Authorization': 'Bearer $token'},
      );
      setState(() {
        for (final item in _items) {
          item['is_read'] = true;
        }
      });
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('All notifications marked as read.')),
        );
      }
    } catch (_) {}
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colorScheme = theme.colorScheme;
    final unreadCount = _items.where((n) => n['is_read'] != true).length;

    return Scaffold(
      appBar: AppBar(
        title: Text(unreadCount > 0 ? 'Notifications ($unreadCount)' : 'Notifications'),
        actions: [
          if (unreadCount > 0)
            TextButton(
              onPressed: _markAllRead,
              child: const Text('Mark all read'),
            ),
          IconButton(
            icon: const Icon(Icons.refresh),
            onPressed: _loadNotifications,
          ),
        ],
      ),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : _error != null
              ? Center(
                  child: Padding(
                    padding: const EdgeInsets.all(24),
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Icon(Icons.notifications_off_outlined, size: 48, color: colorScheme.outline),
                        const SizedBox(height: 12),
                        Text(_error!, textAlign: TextAlign.center),
                        const SizedBox(height: 12),
                        ElevatedButton(onPressed: _loadNotifications, child: const Text('Retry')),
                      ],
                    ),
                  ),
                )
              : _items.isEmpty
                  ? Center(
                      child: Column(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Icon(Icons.notifications_none, size: 52, color: colorScheme.outline),
                          const SizedBox(height: 12),
                          Text('No notifications yet', style: theme.textTheme.titleMedium),
                        ],
                      ),
                    )
                  : RefreshIndicator(
                      onRefresh: _loadNotifications,
                      child: ListView.separated(
                        padding: const EdgeInsets.all(12),
                        itemCount: _items.length,
                        separatorBuilder: (_, __) => const SizedBox(height: 8),
                        itemBuilder: (context, index) {
                          final item = _items[index];
                          final isRead = item['is_read'] == true;
                          final title = (item['title'] ?? item['event_type'] ?? 'Notification').toString();
                          final body = (item['message'] ?? item['body'] ?? '').toString();
                          final createdAt = (item['created_at'] ?? '').toString();
                          final id = (item['id'] ?? '').toString();

                          return Card(
                            color: isRead
                                ? colorScheme.surface
                                : colorScheme.primary.withValues(alpha: 0.08),
                            shape: RoundedRectangleBorder(
                              borderRadius: BorderRadius.circular(12),
                              side: BorderSide(
                                color: isRead
                                    ? colorScheme.outlineVariant
                                    : colorScheme.primary.withValues(alpha: 0.35),
                              ),
                            ),
                            child: ListTile(
                              leading: CircleAvatar(
                                backgroundColor: isRead
                                    ? colorScheme.surfaceContainerHighest
                                    : CrbclTokens.statusInfo.withValues(alpha: 0.15),
                                child: Icon(
                                  isRead ? Icons.mark_email_read_outlined : Icons.notifications_active_outlined,
                                  color: isRead ? colorScheme.outline : colorScheme.primary,
                                  size: 20,
                                ),
                              ),
                              title: Text(
                                title,
                                style: TextStyle(
                                  fontWeight: isRead ? FontWeight.w500 : FontWeight.bold,
                                  fontSize: 14,
                                ),
                              ),
                              subtitle: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  if (body.isNotEmpty) ...[
                                    const SizedBox(height: 4),
                                    Text(body, style: const TextStyle(fontSize: 12.5)),
                                  ],
                                  if (createdAt.isNotEmpty) ...[
                                    const SizedBox(height: 4),
                                    Text(
                                      createdAt.split('T').first,
                                      style: TextStyle(fontSize: 11, color: colorScheme.outline),
                                    ),
                                  ],
                                ],
                              ),
                              onTap: () {
                                if (!isRead && id.isNotEmpty) {
                                  _markRead(id);
                                }
                              },
                            ),
                          );
                        },
                      ),
                    ),
    );
  }
}
