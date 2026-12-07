// Nimbus REST resource: GET /v1/content/files/{id}/script (what a library script asks for, read from its text, never run). Nimbus Sequence Builder or Admin, checked in IntuneImagingContent.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('contentScriptRead', request, response);
})(request, response);
