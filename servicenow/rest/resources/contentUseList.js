// Nimbus REST resource: GET /v1/content/items/{id}/use (the task sequences whose current version uses an older version of this file, and what a new version of each would change). Nimbus Sequence Builder or Admin, checked in IntuneImagingContent.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('contentUseList', request, response);
})(request, response);
