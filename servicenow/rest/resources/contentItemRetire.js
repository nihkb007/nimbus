// Nimbus REST resource: POST /v1/content/items/{id}/retire (a library file or custom step leaves the lists; nothing is deleted). Nimbus Sequence Builder or Admin, checked in IntuneImagingContent.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('contentItemRetire', request, response);
})(request, response);
