/**
 * Emulates the Spring Data Page object structure expected by the React frontend
 */
function makePageResponse(content, totalElements, page, size) {
  const totalPages = totalElements > 0 ? Math.ceil(totalElements / size) : 0;
  return {
    content,
    totalPages,
    totalElements,
    size,
    number: page,
    numberOfElements: content.length,
    first: page === 0,
    last: page >= totalPages - 1,
    empty: content.length === 0
  };
}

/**
 * Parse and clamp pagination query parameters safely
 */
function parsePagination(query = {}, defaultSize = 10, maxSize = 100) {
  const rawPage = parseInt(query.page, 10);
  const rawSize = parseInt(query.size, 10);
  const page = Number.isInteger(rawPage) && rawPage >= 0 ? rawPage : 0;
  const size = Number.isInteger(rawSize) && rawSize > 0 ? Math.min(maxSize, rawSize) : defaultSize;
  return { page, size };
}

module.exports = {
  makePageResponse,
  parsePagination
};
