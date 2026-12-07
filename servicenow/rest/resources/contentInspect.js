// Nimbus REST resource: POST /v1/content/items/{id}/inspect (Nimbus Server reads the published file: an installer's version and signer). Nimbus Sequence Builder or Admin, checked in IntuneImagingContent.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('contentInspect', request, response);
})(request, response);
