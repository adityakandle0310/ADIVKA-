const timeoutMs = 15_000;

function baseUrl(name) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name} is required.`);

  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`${name} must be a valid HTTP or HTTPS URL.`);
  }
  if (!["http:", "https:"].includes(url.protocol)) {
    throw new Error(`${name} must use HTTP or HTTPS.`);
  }
  if (url.username || url.password || url.search || url.hash) {
    throw new Error(`${name} must not contain credentials, a query, or a fragment.`);
  }

  return url.toString().replace(/\/+$/, "");
}

async function check(label, url) {
  try {
    const response = await fetch(url, {
      method: "GET",
      redirect: "follow",
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!response.ok) {
      console.error(`FAIL ${label}: HTTP ${response.status}`);
      return false;
    }

    console.log(`PASS ${label}: HTTP ${response.status}`);
    return true;
  } catch (error) {
    const reason = error instanceof Error ? error.name : "RequestError";
    console.error(`FAIL ${label}: ${reason}`);
    return false;
  }
}

try {
  const apiUrl = baseUrl("STAGING_API_URL");
  const webUrl = baseUrl("STAGING_WEB_URL");
  const results = await Promise.all([
    check("API liveness", `${apiUrl}/health/live`),
    check("API readiness", `${apiUrl}/health/ready`),
    check("Web homepage", webUrl),
  ]);

  if (results.some((passed) => !passed)) process.exitCode = 1;
} catch (error) {
  console.error(error instanceof Error ? error.message : "Invalid staging smoke configuration.");
  console.error("Set STAGING_API_URL and STAGING_WEB_URL to the deployed base URLs.");
  process.exitCode = 2;
}
