<?php
declare(strict_types=1);

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: private, no-store');
header('X-Content-Type-Options: nosniff');

const PAGE_SIZE = 100;

function exportResponse(int $status, array $data): never
{
    http_response_code($status);
    echo json_encode($data, JSON_THROW_ON_ERROR);
    exit;
}

function readLiveEnquiries(string $private, string $cursor): array
{
    $config = json_decode(file_get_contents($private . '/sheets-lovable.json'), true, 16, JSON_THROW_ON_ERROR);
    $curl = curl_init('https://kikieyfdlkuylwafzndz.supabase.co/rest/v1/rpc/dscda_sheets_enquiries');
    curl_setopt_array($curl, [
        CURLOPT_POST => true,
        CURLOPT_POSTFIELDS => json_encode(
            ['sync_key' => $config['export_key'], 'after_id' => $cursor === '' ? null : $cursor],
            JSON_THROW_ON_ERROR
        ),
        CURLOPT_HTTPHEADER => [
            'apikey: ' . $config['api_key'],
            'Content-Type: application/json',
            'Accept: application/json',
        ],
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_CONNECTTIMEOUT => 5,
        CURLOPT_TIMEOUT => 15,
        CURLOPT_FOLLOWLOCATION => false,
    ]);
    $body = curl_exec($curl);
    $status = curl_getinfo($curl, CURLINFO_RESPONSE_CODE);
    curl_close($curl);
    if ($body === false || $status !== 200) {
        throw new RuntimeException('Live enquiry export failed with HTTP ' . $status);
    }
    $rows = json_decode($body, true, 16, JSON_THROW_ON_ERROR);
    if (!is_array($rows) || !array_is_list($rows) || count($rows) > PAGE_SIZE + 1) {
        throw new RuntimeException('Invalid live enquiry export');
    }
    return $rows;
}

function readArchivedEnquiries(string $private, string $cursor): array
{
    $config = require $private . '/config.php';
    $db = new PDO($config['dsn'], $config['username'], $config['password'], [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_EMULATE_PREPARES => false,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
    ]);
    $query = $db->prepare("SELECT e.id, DATE_FORMAT(e.created_at, '%Y-%m-%d %H:%i:%s') AS created_at,
        e.source_type, e.name, e.company, e.email, e.phone, e.product_interest, e.message, e.status,
        COALESCE(NULLIF(TRIM(p.full_name), ''), u.email) AS salesperson,
        DATE_FORMAT(e.updated_at, '%Y-%m-%d %H:%i:%s') AS updated_at
        FROM enquiries e
        LEFT JOIN users u ON u.id = e.assigned_to
        LEFT JOIN profiles p ON p.user_id = e.assigned_to
        WHERE e.id > ? ORDER BY e.id LIMIT 101");
    $query->execute([$cursor]);
    return $query->fetchAll();
}

function exportPage(array $archive, array $live): array
{
    $byId = array_column($archive, null, 'id');
    foreach ($live as $row) {
        $byId[$row['id']] = $row;
    }
    ksort($byId, SORT_STRING);
    $rows = array_values(array_slice($byId, 0, PAGE_SIZE));
    return [
        'rows' => $rows,
        'next' => count($byId) > PAGE_SIZE ? $rows[PAGE_SIZE - 1]['id'] : null,
    ];
}

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
    header('Allow: POST');
    exportResponse(405, ['error' => 'POST required']);
}

try {
    $private = dirname(__DIR__, 2) . '/dscda-private';
    $secret = trim(file_get_contents($private . '/sheets-sync-token'));
    $provided = $_SERVER['HTTP_X_DSCDA_SYNC_KEY'] ?? '';
    if (strlen($secret) !== 64 || !hash_equals($secret, $provided)) {
        exportResponse(401, ['error' => 'Unauthorized']);
    }

    $cursor = $_GET['after'] ?? '';
    if (!is_string($cursor) || ($cursor !== '' && !preg_match('/\A[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\z/', $cursor))) {
        exportResponse(400, ['error' => 'Invalid cursor']);
    }

    $live = readLiveEnquiries($private, $cursor);
    $archive = readArchivedEnquiries($private, $cursor);
    exportResponse(200, exportPage($archive, $live));
} catch (Throwable $error) {
    error_log('DSCDA Sheets export: ' . ($error instanceof PDOException ? 'Archive database unavailable' : $error->getMessage()));
    exportResponse(503, ['error' => 'Export unavailable']);
}
