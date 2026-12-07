// Nimbus REST resource: GET /v1/content (Content list). Nimbus Sequence Builder or Admin, checked in IntuneImagingContent.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('contentList', request, response);
})(request, response);
