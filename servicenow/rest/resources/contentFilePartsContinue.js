// Nimbus REST resource: POST /v1/content/files/{id}/parts-continue (Content continue file parts). Nimbus Sequence Builder or Admin, checked in IntuneImagingContent.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('contentFilePartsContinue', request, response);
})(request, response);
