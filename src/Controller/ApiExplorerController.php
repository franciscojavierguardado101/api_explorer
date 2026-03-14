<?php

declare(strict_types=1);

namespace Drupal\api_explorer\Controller;

use Drupal\Core\Controller\ControllerBase;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;

class ApiExplorerController extends ControllerBase {

  public function page(): array {
    return [
      '#theme' => 'api_explorer_page',
      '#attached' => [
        'library' => ['api_explorer/api_explorer'],
      ],
      '#cache' => ['max-age' => 0],
    ];
  }

  public function fetch(Request $request): JsonResponse {
    $data = json_decode($request->getContent(), TRUE);
    $url = $data['url'] ?? '';
    $method = strtoupper($data['method'] ?? 'GET');
    $headers = $data['headers'] ?? [];
    $body = $data['body'] ?? null;

    if (empty($url)) {
      return new JsonResponse(['error' => 'No URL provided.'], 400);
    }

    if (!filter_var($url, FILTER_VALIDATE_URL)) {
      return new JsonResponse(['error' => 'Invalid URL format.'], 400);
    }

    try {
      $client = \Drupal::httpClient();

      $options = [
        'headers' => array_merge([
          'Accept' => 'application/json',
          'User-Agent' => 'FranciscoUniverse-APIExplorer/1.0',
        ], $headers),
        'timeout' => 15,
        'http_errors' => false,
        'verify' => false,
      ];

      if ($body && in_array($method, ['POST', 'PUT', 'PATCH'])) {
        $options['json'] = is_array($body) ? $body : json_decode($body, true);
      }

      $response = $client->request($method, $url, $options);
      $statusCode = $response->getStatusCode();
      $responseHeaders = [];
      foreach ($response->getHeaders() as $name => $values) {
        $responseHeaders[$name] = implode(', ', $values);
      }
      $rawBody = (string) $response->getBody();
      $contentType = $responseHeaders['Content-Type'] ?? $responseHeaders['content-type'] ?? '';

      $parsed = null;
      if (str_contains($contentType, 'json')) {
        $parsed = json_decode($rawBody, true);
      }

      return new JsonResponse([
        'status' => $statusCode,
        'headers' => $responseHeaders,
        'raw' => $rawBody,
        'parsed' => $parsed,
        'content_type' => $contentType,
        'url' => $url,
        'method' => $method,
        'timestamp' => date('Y-m-d H:i:s'),
      ]);

    } catch (\Exception $e) {
      return new JsonResponse(['error' => 'Request failed: ' . $e->getMessage()], 500);
    }
  }

}
