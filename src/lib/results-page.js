(function (global) {
  'use strict';

  /**
   * True when the URL is a single-event results view (latest or dated/numeric),
   * excluding listing pages such as event history or club list.
   *
   * @param {string} url
   * @returns {boolean}
   */
  function isParkrunEventResultsPage(url) {
    if (typeof url !== 'string') {
      return false;
    }
    if (url.includes('/latestresults')) {
      return true;
    }
    return /\/results\/(?:\d{4}-\d{2}-\d{2}|\d+)\//.test(url);
  }

  /**
   * Count volunteers: new markup uses one table row per volunteer; legacy markup
   * listed linked names inside a paragraph following the Results block.
   *
   * @param {Document} doc
   * @returns {number}
   */
  function countVolunteers(doc) {
    const fromRows = doc.querySelectorAll(
      'table.Volunteers-table tbody .Volunteers-table-row',
    );
    if (fromRows.length > 0) {
      return fromRows.length;
    }
    const legacyParagraph = doc.querySelector('div.Results + div p');
    if (legacyParagraph) {
      return legacyParagraph.querySelectorAll('a').length;
    }
    return 0;
  }

  global.parkrunResultsPage = {
    isParkrunEventResultsPage,
    countVolunteers,
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
