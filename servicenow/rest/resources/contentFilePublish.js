// Nimbus REST resource: POST /v1/content/files/{id}/publish (Content publish file). Nimbus Sequence Builder or Admin, checked in IntuneImagingContent.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('contentFilePublish', request, response);
})(request, response);
