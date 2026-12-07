// Nimbus REST resource: POST /v1/content/files/{id}/parts-publish (Content publish file parts). Nimbus Sequence Builder or Admin, checked in IntuneImagingContent.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('contentFilePartsPublish', request, response);
})(request, response);
