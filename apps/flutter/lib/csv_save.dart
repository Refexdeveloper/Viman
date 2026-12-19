/// Saves a CSV file. The browser build replaces this with a download.
void saveCsv(String filename, List<int> bytes) {
  throw UnsupportedError('CSV download is available in the browser.');
}
